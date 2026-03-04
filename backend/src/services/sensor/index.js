/**
 * Sensor Service
 *
 * Monitors environmental sensors (presence, temperature, humidity)
 * from ESP32 devices via MQTT and HTTP.
 *
 * Receives data from ESP32, stores it in memory, and provides triggers
 * that the sensorEventEvaluator checks when new data arrives.
 */

const BaseService = require('../../core/BaseService');
const logger = require('../../utils/logger');
const mqttClient = require('../../mqtt/mqttClient');
const { mqttConfig } = require('../../config/mqtt.config');

// --- Internal State (ESP32 sensor data) ---

/** @type {Map<string, Object>} Zone -> last presence data */
const presenceState = new Map();

/** @type {Map<string, Object>} Zone -> temperature data */
const temperatureState = new Map();

/** @type {Map<string, Object>} Zone -> humidity data */
const humidityState = new Map();

/** @type {boolean} */
let initialized = false;

// --- Helper Functions ---

/**
 * Normalize zone name for consistent map keys.
 * "Living Room", "living-room", "living_room" all become "livingroom"
 */
function normalizeZone(z) {
  return (z || 'default').toLowerCase().replace(/[\s\-_]+/g, '');
}

/** Return the first value from a Map, or null if empty. */
function _firstValue(map) {
  const it = map.values().next();
  return it.done ? null : it.value;
}

function updatePresenceState(zone, present, deviceId) {
  zone = normalizeZone(zone);
  const now = new Date().toISOString();

  if (!presenceState.has(zone)) {
    presenceState.set(zone, {
      present: false,
      lastPresenceAt: null,
      lastNoPresenceAt: null,
      deviceId: null,
    });
  }

  const state = presenceState.get(zone);
  state.present = present;
  state.deviceId = deviceId;

  if (present) {
    state.lastPresenceAt = now;
  } else {
    state.lastNoPresenceAt = now;
  }

  logger.debug({ zone, present, deviceId }, 'Presence state updated');
}

function updateTemperatureState(zone, temperature, deviceId) {
  zone = normalizeZone(zone);
  const now = new Date().toISOString();

  if (!temperatureState.has(zone)) {
    temperatureState.set(zone, {
      temperature: null,
      lastReadingAt: null,
      deviceId: null,
      history: [],
    });
  }

  const state = temperatureState.get(zone);
  state.temperature = temperature;
  state.lastReadingAt = now;
  state.deviceId = deviceId;

  state.history.unshift({ temperature, timestamp: now });
  if (state.history.length > 10) state.history.pop();

  logger.debug({ zone, temperature, deviceId }, 'Temperature state updated');
}

function updateHumidityState(zone, humidity, deviceId) {
  zone = normalizeZone(zone);
  const now = new Date().toISOString();

  if (!humidityState.has(zone)) {
    humidityState.set(zone, {
      humidity: null,
      lastReadingAt: null,
      deviceId: null,
      history: [],
    });
  }

  const state = humidityState.get(zone);
  state.humidity = humidity;
  state.lastReadingAt = now;
  state.deviceId = deviceId;

  state.history.unshift({ humidity, timestamp: now });
  if (state.history.length > 10) state.history.pop();

  logger.debug({ zone, humidity, deviceId }, 'Humidity state updated');
}

// --- Service Class ---

class SensorService extends BaseService {
  constructor() {
    super({
      id: 'sensor',
      name: 'Sensor Service',
      description:
        'Monitors environmental sensors (presence, temperature, humidity) from ESP32 devices via MQTT and HTTP.',
      serviceType: 'SENSOR',
      protocol: 'MQTT',
      connectionConfig: {
        mqtt: {
          localBroker: mqttConfig.brokerUrl,
        },
        http: {
          endpoint: '/api/sensors/data',
          method: 'POST',
        },
      },
    });

    this.triggers = [
      {
        id: 'presence_detected',
        name: 'Presence Detected',
        description: 'Fires when PIR sensor detects movement in the room',
        triggerType: 'EVENT',
        defaultTemplate: 'Presence detected in {{zone}} at {{timestamp}}',
        configSchema: {
          type: 'object',
          properties: {
            zone: {
              type: 'string',
              description: 'Room / zone name (optional filter)',
              placeholder: 'Living Room',
            },
          },
          required: [],
        },
        ingredients: ['timestamp', 'zone', 'device_id', 'present', 'temperature', 'humidity'],
      },
      {
        id: 'no_presence',
        name: 'No Presence for Duration',
        description: 'Fires when no movement is detected for a specified duration',
        triggerType: 'CONDITION',
        defaultTemplate: 'No presence detected for {{duration}} minutes since {{lastPresenceAt}}',
        configSchema: {
          type: 'object',
          properties: {
            zone: {
              type: 'string',
              description: 'Zone/room to monitor',
            },
            duration_minutes: {
              type: 'number',
              description: 'Minutes without presence before triggering',
              default: 30,
              minimum: 1,
              maximum: 1440,
              placeholder: 30,
            },
          },
          required: ['duration_minutes'],
        },
        ingredients: ['timestamp', 'zone', 'duration', 'lastPresenceAt'],
      },
      {
        id: 'sensor_temperature',
        name: 'Room Temperature',
        description: 'Fires when room temperature meets a specified condition',
        triggerType: 'CONDITION',
        defaultTemplate: 'Room temperature: {{temperature}} degrees C in {{zone}}',
        configSchema: {
          type: 'object',
          properties: {
            zone: {
              type: 'string',
              description: 'Room / zone name',
              placeholder: 'Living Room',
            },
            operator: {
              type: 'string',
              description: 'Comparison operator',
              enum: ['gt', 'lt', 'gte', 'lte', 'eq'],
              enumLabels: [
                '> Greater than',
                '< Less than',
                '>= Greater than or equal',
                '<= Less than or equal',
                '= Equal to',
              ],
              default: 'gt',
            },
            threshold: {
              type: 'number',
              description: 'Temperature threshold in Celsius',
              minimum: -20,
              maximum: 50,
              default: 20,
            },
          },
          required: ['operator', 'threshold'],
        },
        ingredients: [
          'timestamp',
          'zone',
          'temperature',
          'device_id',
          'threshold',
          'operator',
          'humidity',
          'present',
        ],
      },
      {
        id: 'sensor_humidity',
        name: 'Room Humidity',
        description: 'Fires when room humidity meets a specified condition',
        triggerType: 'CONDITION',
        defaultTemplate: 'Room humidity: {{humidity}}% in {{zone}}',
        configSchema: {
          type: 'object',
          properties: {
            zone: {
              type: 'string',
              description: 'Room / zone name',
              placeholder: 'Living Room',
            },
            operator: {
              type: 'string',
              description: 'Comparison operator',
              enum: ['gt', 'lt', 'gte', 'lte', 'eq'],
              enumLabels: [
                '> Greater than',
                '< Less than',
                '>= Greater than or equal',
                '<= Less than or equal',
                '= Equal to',
              ],
              default: 'gt',
            },
            threshold: {
              type: 'number',
              description: 'Humidity threshold in percentage',
              minimum: 0,
              maximum: 100,
              default: 60,
            },
          },
          required: ['operator', 'threshold'],
        },
        ingredients: [
          'timestamp',
          'zone',
          'humidity',
          'device_id',
          'threshold',
          'operator',
          'temperature',
          'present',
        ],
      },
    ];

    this.actions = [];
  }

  async executeAction() {
    throw new Error('Sensor Service does not execute actions');
  }

  // --- Trigger Data ---

  getTriggerData(trigger, config) {
    const zone = normalizeZone(config.zone);
    const presState = presenceState.get(zone) || {};
    const tempState = temperatureState.get(zone) || {};
    const humState = humidityState.get(zone) || {};

    const commonSensorData = {
      timestamp: new Date().toISOString(),
      zone,
      device_id: presState.deviceId || tempState.deviceId || humState.deviceId || null,
      present: presState.present ?? null,
      temperature: tempState.temperature ?? null,
      humidity: humState.humidity ?? null,
    };

    switch (trigger.id) {
      case 'presence_detected':
        return commonSensorData;

      case 'no_presence': {
        const lastPresence = presState.lastPresenceAt ? new Date(presState.lastPresenceAt) : null;
        const duration = lastPresence
          ? Math.floor((Date.now() - lastPresence.getTime()) / 60000)
          : null;

        return {
          ...commonSensorData,
          duration,
          lastPresenceAt: presState.lastPresenceAt,
        };
      }

      case 'sensor_temperature':
        return {
          ...commonSensorData,
          threshold: config.threshold,
          operator: config.operator,
        };

      case 'sensor_humidity':
        return {
          ...commonSensorData,
          threshold: config.threshold,
          operator: config.operator,
        };

      default:
        return commonSensorData;
    }
  }

  // --- Trigger Checking ---

  checkTrigger(trigger, config) {
    const zone = normalizeZone(config.zone);

    switch (trigger.id) {
      case 'presence_detected': {
        const presState = presenceState.get(zone);
        if (!presState) return { fired: false };

        const present = presState.present;
        const shouldFire = config.zone ? presState.present : present;

        if (shouldFire) {
          return {
            fired: true,
            data: {
              timestamp: new Date().toISOString(),
              zone,
              present: presState.present,
              device_id: presState.deviceId,
            },
          };
        }
        return { fired: false };
      }

      case 'no_presence': {
        const presState = presenceState.get(zone);
        if (!presState || !presState.lastPresenceAt) return { fired: false };

        const lastPresence = new Date(presState.lastPresenceAt);
        const minutesSincePresence = Math.floor((Date.now() - lastPresence.getTime()) / 60000);
        const shouldFire = minutesSincePresence >= config.duration_minutes;

        if (shouldFire) {
          return {
            fired: true,
            data: {
              timestamp: new Date().toISOString(),
              zone,
              duration: minutesSincePresence,
              lastPresenceAt: presState.lastPresenceAt,
            },
          };
        }
        return { fired: false };
      }

      case 'sensor_temperature': {
        const tempState = temperatureState.get(zone);
        if (!tempState || tempState.temperature === null || tempState.temperature === undefined)
          return { fired: false };

        const { temperature } = tempState;
        const { operator, threshold } = config;

        const operators = {
          gt: (a, b) => a > b,
          lt: (a, b) => a < b,
          eq: (a, b) => Math.abs(a - b) < 0.5,
          gte: (a, b) => a >= b,
          lte: (a, b) => a <= b,
        };

        const shouldFire = operators[operator]?.(temperature, threshold) || false;

        if (shouldFire) {
          return {
            fired: true,
            data: {
              timestamp: new Date().toISOString(),
              zone,
              temperature,
              device_id: tempState.deviceId,
              threshold,
              operator,
            },
          };
        }
        return { fired: false };
      }

      case 'sensor_humidity': {
        const humState = humidityState.get(zone);
        if (!humState || humState.humidity === null || humState.humidity === undefined)
          return { fired: false };

        const { humidity } = humState;
        const { operator, threshold } = config;

        const operators = {
          gt: (a, b) => a > b,
          lt: (a, b) => a < b,
          eq: (a, b) => Math.abs(a - b) < 0.5,
          gte: (a, b) => a >= b,
          lte: (a, b) => a <= b,
        };

        const shouldFire = operators[operator]?.(humidity, threshold) || false;

        if (shouldFire) {
          return {
            fired: true,
            data: {
              timestamp: new Date().toISOString(),
              zone,
              humidity,
              device_id: humState.deviceId,
              threshold,
              operator,
            },
          };
        }
        return { fired: false };
      }

      default:
        return { fired: false };
    }
  }

  // --- HTTP Sensor Data Handlers (called by sensors controller) ---

  handlePresenceData(data) {
    const { zone = 'default', present, device_id } = data;
    updatePresenceState(zone, present, device_id);

    logger.info({ zone, present, device_id }, 'Presence data received');

    return { success: true, zone, present, timestamp: new Date().toISOString() };
  }

  handleTemperatureData(data) {
    const { zone = 'default', temperature, device_id } = data;
    updateTemperatureState(zone, temperature, device_id);

    logger.info({ zone, temperature, device_id }, 'Temperature data received');

    return { success: true, zone, temperature, timestamp: new Date().toISOString() };
  }

  handleHumidityData(data) {
    const { zone = 'default', humidity, device_id } = data;
    updateHumidityState(zone, humidity, device_id);

    logger.info({ zone, humidity, device_id }, 'Humidity data received');

    return { success: true, zone, humidity, timestamp: new Date().toISOString() };
  }

  handleSensorData(data) {
    const { zone = 'default', device_id } = data;
    const results = {};

    if (data.present !== undefined) {
      updatePresenceState(zone, data.present, device_id);
      results.presence = data.present;
    }

    if (data.temperature !== undefined) {
      updateTemperatureState(zone, data.temperature, device_id);
      results.temperature = data.temperature;
    }

    if (data.humidity !== undefined) {
      updateHumidityState(zone, data.humidity, device_id);
      results.humidity = data.humidity;
    }

    logger.info({ zone, device_id, ...results }, 'Sensor data received');

    return { success: true, zone, ...results, timestamp: new Date().toISOString() };
  }

  // --- Status Methods ---

  getPresenceState(zone) {
    return presenceState.get(normalizeZone(zone)) || _firstValue(presenceState);
  }

  getTemperatureState(zone) {
    return temperatureState.get(normalizeZone(zone)) || _firstValue(temperatureState);
  }

  getHumidityState(zone) {
    return humidityState.get(normalizeZone(zone)) || _firstValue(humidityState);
  }

  getSensorState(zone) {
    const z = normalizeZone(zone);
    return {
      presence: presenceState.get(z) || _firstValue(presenceState),
      temperature: temperatureState.get(z) || _firstValue(temperatureState),
      humidity: humidityState.get(z) || _firstValue(humidityState),
    };
  }

  /**
   * Returns the latest sensor readings from any zone.
   * Used when zone matching is not important (single ESP32 setups).
   */
  getLatestReadings() {
    const temp = _firstValue(temperatureState);
    const hum = _firstValue(humidityState);
    const pres = _firstValue(presenceState);

    return {
      temperature: temp?.temperature ?? null,
      humidity: hum?.humidity ?? null,
      present: pres?.present ?? null,
      deviceId: temp?.deviceId || hum?.deviceId || pres?.deviceId || null,
      hasData: !!(temp || hum || pres),
    };
  }

  getStatus() {
    return {
      initialized,
      localMqttConnected: mqttClient.isConnected,
      presenceZones: Object.fromEntries(presenceState),
      temperatureZones: Object.fromEntries(temperatureState),
      humidityZones: Object.fromEntries(humidityState),
    };
  }

  // --- Lifecycle ---

  async initialize() {
    if (initialized) {
      logger.warn('Sensor service already initialized');
      return;
    }

    logger.info('Initializing Sensor Service...');

    try {
      initialized = true;
      logger.info('Sensor Service initialized successfully');
    } catch (error) {
      logger.error({ error: error.message }, 'Failed to initialize Sensor Service');
    }
  }

  async shutdown() {
    logger.info('Shutting down Sensor Service...');

    try {
      presenceState.clear();
      temperatureState.clear();
      humidityState.clear();
      initialized = false;

      logger.info('Sensor Service shutdown complete');
    } catch (error) {
      logger.error({ error: error.message }, 'Error during Sensor Service shutdown');
    }
  }
}

module.exports = new SensorService();
