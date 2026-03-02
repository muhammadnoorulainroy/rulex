require('dotenv').config();

const http = require('http');
const path = require('path');
const app = require('./app');
const logger = require('./utils/logger');
const config = require('./config');
const { connectDatabase, disconnectDatabase } = require('./utils/db');
const serviceRegistry = require('./core/serviceRegistry');
const { syncDefinitions } = require('./core/syncDefinitions');
const ruleEngine = require('./core/ruleEngine');
const { startWorker, stopWorker } = require('./workers/ruleWorker');
const { setupBullBoard } = require('./routes/admin.routes');
const { closeQueue } = require('./queues/ruleQueue');
const { closeConnection } = require('./queues/connection');
const mqttClient = require('./mqtt/mqttClient');
const emseClient = require('./mqtt/emseClient');
const { isConfigured: isMqttConfigured } = require('./config/mqtt.config');
const { isConfigured: isEmseConfigured } = require('./config/emse.config');
const { initializeWebSocket } = require('./websocket');
const { weatherConditionPoller } = require('./services/weather/weatherConditionPoller');

const PORT = config.port || 3000;
const ENABLE_SCHEDULER = process.env.ENABLE_SCHEDULER !== 'false';
const ENABLE_MQTT = process.env.ENABLE_MQTT !== 'false';
const ENABLE_WEATHER_POLLING = process.env.WEATHER_POLLING_ENABLED !== 'false';
const ENABLE_EMSE = process.env.ENABLE_EMSE !== 'false';

// Initialize local MQTT broker connection
async function initializeMqtt() {
  if (!ENABLE_MQTT) {
    logger.info('MQTT disabled via ENABLE_MQTT=false');
    return false;
  }

  if (!isMqttConfigured()) {
    logger.warn('MQTT not configured - skipping MQTT initialization');
    return false;
  }

  try {
    await mqttClient.connect();
    logger.info('MQTT broker connected successfully');
    return true;
  } catch (error) {
    logger.error(
      { error: error.message },
      'Failed to connect to MQTT broker - MQTT features will be unavailable'
    );
    logger.info('Start MQTT broker with: docker compose up -d mqtt');
    return false;
  }
}

// Initialize EMSE building MQTT connection
async function initializeEmse() {
  if (!ENABLE_EMSE) {
    logger.info('EMSE MQTT disabled via ENABLE_EMSE=false');
    return false;
  }

  if (!isEmseConfigured()) {
    logger.warn('EMSE MQTT not configured (set EMSE_MQTT_BROKER_URL and EMSE_ROOMS)');
    return false;
  }

  try {
    await emseClient.connect();
    logger.info('EMSE MQTT broker connected successfully');
    return true;
  } catch (error) {
    logger.error(
      { error: error.message },
      'Failed to connect to EMSE MQTT broker — heating features will be unavailable'
    );
    logger.info('EMSE broker is only accessible on campus Wi-Fi');
    return false;
  }
}

async function initializeServices() {
  const servicesPath = path.join(__dirname, 'services');
  serviceRegistry.autoDiscover(servicesPath);
  await serviceRegistry.initializeAll();

  logger.info(
    {
      services: serviceRegistry.getAllServices().map((s) => s.id),
    },
    'Services initialized'
  );
}

async function initializeScheduler() {
  if (!ENABLE_SCHEDULER) {
    logger.info('Scheduler disabled via ENABLE_SCHEDULER=false');
    return;
  }

  try {
    setupBullBoard(app);
    startWorker();

    logger.info('Scheduler initialized (Bull Queue + Worker)');
  } catch (error) {
    logger.error(
      { error: error.message },
      'Failed to initialize scheduler - Redis may not be running'
    );
    logger.info('Scheduler disabled. Start Redis with: docker compose up -d');
  }
}

async function initializeWeatherPolling() {
  if (!ENABLE_WEATHER_POLLING) {
    logger.info('Weather condition polling disabled via WEATHER_POLLING_ENABLED=false');
    return false;
  }

  try {
    const started = await weatherConditionPoller.start();
    if (started) {
      const status = weatherConditionPoller.getStatus();
      logger.info({ intervalMinutes: status.intervalMinutes }, 'Weather condition polling started');
    }
    return started;
  } catch (error) {
    logger.error({ error: error.message }, 'Failed to start weather condition polling');
    return false;
  }
}

async function startServer() {
  try {
    await connectDatabase();

    // Initialize MQTT brokers (before services, as services may depend on them)
    const mqttConnected = await initializeMqtt();
    const emseConnected = await initializeEmse();

    // Initialize services
    await initializeServices();
    await syncDefinitions();
    await initializeScheduler();
    await ruleEngine.initialize();

    // Start weather condition polling (after rule engine is ready)
    const weatherPollingStarted = await initializeWeatherPolling();

    // Create HTTP server for both Express and Socket.IO
    const server = http.createServer(app);

    // Initialize WebSocket server
    initializeWebSocket(server);

    server.listen(PORT, () => {
      logger.info(`Server running on port ${PORT}`);
      logger.info(`Environment: ${config.nodeEnv}`);
      logger.info(`MQTT (local): ${mqttConnected ? 'connected' : 'not connected'}`);
      logger.info(`MQTT (EMSE): ${emseConnected ? 'connected' : 'not connected'}`);
      logger.info('WebSocket server initialized');
      if (weatherPollingStarted) {
        const pollerStatus = weatherConditionPoller.getStatus();
        logger.info(`Weather condition polling: every ${pollerStatus.intervalMinutes} minutes`);
      }
      if (ENABLE_SCHEDULER) {
        logger.info('Bull Board available at /admin/queues');
      }
    });

    return server;
  } catch (error) {
    logger.error({ error }, 'Failed to start server');
    process.exit(1);
  }
}

const shutdown = async (signal) => {
  logger.info(`${signal} received. Shutting down gracefully...`);

  try {
    // Stop weather condition polling
    weatherConditionPoller.stop();

    await ruleEngine.shutdown();
    await stopWorker();
    await closeQueue();
    await closeConnection();

    // Shutdown services (which may use MQTT)
    await serviceRegistry.shutdownAll();

    // Disconnect from MQTT brokers
    if (emseClient.isConnected) {
      await emseClient.disconnect();
      logger.info('EMSE MQTT broker disconnected');
    }

    if (mqttClient.isConnected) {
      await mqttClient.disconnect();
      logger.info('Local MQTT broker disconnected');
    }

    // Disconnect database
    await disconnectDatabase();

    process.exit(0);
  } catch (error) {
    logger.error({ error }, 'Error during shutdown');
    process.exit(1);
  }
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('uncaughtException', (error) => {
  logger.error({ error }, 'Uncaught exception');
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error({ reason, promise }, 'Unhandled rejection');
  process.exit(1);
});

startServer();
