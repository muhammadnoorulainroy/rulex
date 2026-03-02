/**
 * MQTT Client Service
 * Singleton MQTT client with automatic reconnection, error handling,
 * and event-based message routing.
 *
 * Features:
 * - Automatic reconnection with exponential backoff
 * - Topic subscription management
 * - Message routing via EventEmitter
 * - Connection state tracking
 * - Graceful shutdown
 *
 * @module mqtt/mqttClient
 * @see {@link https://github.com/mqttjs/MQTT.js} MQTT.js library
 *
 * Environment Variables:
 * - MQTT_BROKER_URL: Broker connection URL (default: mqtt://localhost:1883)
 * - MQTT_USERNAME: Optional authentication username
 * - MQTT_PASSWORD: Optional authentication password
 * - MQTT_CLIENT_ID: Custom client identifier
 *
 * @example
 * // Connect and publish
 * const mqttClient = require('./mqtt/mqttClient');
 * await mqttClient.connect();
 * await mqttClient.publish('rulex/heating/living_room/command', { action: 'turn_on' });
 */

const mqtt = require('mqtt');
const { EventEmitter } = require('events');
const logger = require('../utils/logger');
const {
  mqttConfig,
  getMqttClientOptions,
  resolveTopic,
  validateConfig,
} = require('../config/mqtt.config');

class MqttClient extends EventEmitter {
  constructor() {
    super();

    /** @type {mqtt.MqttClient|null} */
    this.client = null;

    /** @type {boolean} */
    this.isConnected = false;

    /** @type {boolean} */
    this.isConnecting = false;

    /** @type {Map<string, Set<Function>>} Topic -> callback handlers */
    this.subscriptions = new Map();

    /** @type {number} */
    this.reconnectAttempts = 0;

    /** @type {number} Maximum reconnect attempts before giving up */
    this.maxReconnectAttempts = 10;

    /** @type {Object} Connection metrics */
    this.metrics = {
      messagesPublished: 0,
      messagesReceived: 0,
      connectionAttempts: 0,
      lastConnectedAt: null,
      lastDisconnectedAt: null,
      lastMessageAt: null,
    };

    this.on('error', () => {});
  }

  /**
   * Connect to the MQTT broker
   * @returns {Promise<void>}
   */
  async connect() {
    if (this.isConnected) {
      logger.warn('MQTT client already connected');
      return;
    }

    if (this.isConnecting) {
      logger.warn('MQTT connection already in progress');
      return;
    }

    // Validate configuration first
    const validation = validateConfig();
    for (const warning of validation.warnings) {
      logger.warn(warning);
    }
    if (!validation.valid) {
      const errorMsg = `MQTT configuration invalid: ${validation.errors.join(', ')}`;
      logger.error(errorMsg);
      throw new Error(errorMsg);
    }

    this.isConnecting = true;
    this.metrics.connectionAttempts++;

    return new Promise((resolve, reject) => {
      const options = getMqttClientOptions();

      logger.info(
        { brokerUrl: mqttConfig.brokerUrl, clientId: options.clientId },
        'Connecting to MQTT broker...'
      );

      this.client = mqtt.connect(mqttConfig.brokerUrl, options);

      // Connection successful
      this.client.on('connect', () => {
        this.isConnected = true;
        this.isConnecting = false;
        this.reconnectAttempts = 0;
        this.metrics.lastConnectedAt = new Date().toISOString();

        logger.info({ brokerUrl: mqttConfig.brokerUrl }, 'Successfully connected to MQTT broker');

        // Re-subscribe to all topics after reconnection
        this._resubscribeAll();

        this.emit('connected');
        resolve();
      });

      // Connection error
      this.client.on('error', (error) => {
        logger.error({ error: error.message, code: error.code }, 'MQTT connection error');

        if (this.isConnecting) {
          this.isConnecting = false;
          this.client.end(true);
          this.client = null;
          reject(error);
          return;
        }

        this.emit('error', error);
      });

      // Disconnection
      this.client.on('close', () => {
        const wasConnected = this.isConnected;
        this.isConnected = false;
        this.metrics.lastDisconnectedAt = new Date().toISOString();

        if (wasConnected) {
          logger.warn('Disconnected from MQTT broker');
          this.emit('disconnected');
        }
      });

      // Reconnection attempt
      this.client.on('reconnect', () => {
        this.reconnectAttempts++;
        this.metrics.connectionAttempts++;

        logger.info(
          { attempt: this.reconnectAttempts, max: this.maxReconnectAttempts },
          'Attempting to reconnect to MQTT broker...'
        );

        if (this.reconnectAttempts >= this.maxReconnectAttempts) {
          logger.error('Max reconnection attempts reached, giving up');
          this.client.end(true);
          this.emit('max_reconnect_reached');
        }
      });

      // Message received
      this.client.on('message', (topic, payload, packet) => {
        this.metrics.messagesReceived++;
        this.metrics.lastMessageAt = new Date().toISOString();

        try {
          // Try to parse as JSON, fallback to string
          let message;
          try {
            message = JSON.parse(payload.toString());
          } catch {
            message = payload.toString();
          }

          logger.debug({ topic, qos: packet.qos, retain: packet.retain }, 'MQTT message received');

          // Route to topic-specific handlers
          this._routeMessage(topic, message, packet);

          // Emit generic message event
          this.emit('message', { topic, message, packet });
        } catch (error) {
          logger.error({ topic, error: error.message }, 'Error processing MQTT message');
        }
      });

      // Offline event
      this.client.on('offline', () => {
        logger.warn('MQTT client is offline');
        this.emit('offline');
      });

      // Connection timeout
      setTimeout(() => {
        if (this.isConnecting) {
          this.isConnecting = false;
          const error = new Error('MQTT connection timeout');
          logger.error(error.message);
          reject(error);
        }
      }, mqttConfig.connectTimeout + 5000);
    });
  }

  /**
   * Disconnect from the MQTT broker
   * @param {boolean} [force=false] - Force immediate disconnect
   * @returns {Promise<void>}
   */
  async disconnect(force = false) {
    if (!this.client) {
      return;
    }

    return new Promise((resolve) => {
      logger.info('Disconnecting from MQTT broker...');

      this.client.end(force, {}, () => {
        this.isConnected = false;
        this.isConnecting = false;
        this.client = null;
        this.subscriptions.clear();

        logger.info('Disconnected from MQTT broker');
        resolve();
      });
    });
  }

  /**
   * Publish a message to a topic
   * @param {string} topic - Topic to publish to
   * @param {Object|string} message - Message to publish
   * @param {Object} [options] - Publish options
   * @param {number} [options.qos] - Quality of Service (0, 1, or 2)
   * @param {boolean} [options.retain] - Retain message on broker
   * @returns {Promise<void>}
   */
  async publish(topic, message, options = {}) {
    if (!this.isConnected) {
      throw new Error('MQTT client not connected');
    }

    const payload = typeof message === 'string' ? message : JSON.stringify(message);

    const publishOptions = {
      qos: options.qos ?? mqttConfig.defaultQos,
      retain: options.retain ?? false,
    };

    return new Promise((resolve, reject) => {
      this.client.publish(topic, payload, publishOptions, (error) => {
        if (error) {
          logger.error({ topic, error: error.message }, 'Failed to publish MQTT message');
          reject(error);
        } else {
          this.metrics.messagesPublished++;
          logger.debug(
            { topic, qos: publishOptions.qos, retain: publishOptions.retain },
            'MQTT message published'
          );
          resolve();
        }
      });
    });
  }

  /**
   * Subscribe to a topic
   * @param {string} topic - Topic to subscribe to (supports wildcards)
   * @param {Function} [handler] - Optional callback for messages on this topic
   * @param {Object} [options] - Subscribe options
   * @returns {Promise<void>}
   */
  async subscribe(topic, handler = null, options = {}) {
    if (!this.isConnected) {
      throw new Error('MQTT client not connected');
    }

    const subscribeOptions = {
      qos: options.qos ?? mqttConfig.defaultQos,
    };

    return new Promise((resolve, reject) => {
      this.client.subscribe(topic, subscribeOptions, (error, granted) => {
        if (error) {
          logger.error({ topic, error: error.message }, 'Failed to subscribe to MQTT topic');
          reject(error);
        } else {
          // Track subscription
          if (!this.subscriptions.has(topic)) {
            this.subscriptions.set(topic, new Set());
          }
          if (handler) {
            this.subscriptions.get(topic).add(handler);
          }

          logger.info({ topic, qos: granted[0]?.qos }, 'Subscribed to MQTT topic');
          resolve();
        }
      });
    });
  }

  /**
   * Unsubscribe from a topic
   * @param {string} topic - Topic to unsubscribe from
   * @param {Function} [handler] - Specific handler to remove
   * @returns {Promise<void>}
   */
  async unsubscribe(topic, handler = null) {
    if (!this.client) {
      return;
    }

    // Remove handler from subscriptions
    if (this.subscriptions.has(topic)) {
      if (handler) {
        this.subscriptions.get(topic).delete(handler);
      } else {
        this.subscriptions.delete(topic);
      }
    }

    // Only unsubscribe from broker if no handlers left
    if (!this.subscriptions.has(topic) || this.subscriptions.get(topic).size === 0) {
      return new Promise((resolve, reject) => {
        this.client.unsubscribe(topic, (error) => {
          if (error) {
            logger.error({ topic, error: error.message }, 'Failed to unsubscribe from MQTT topic');
            reject(error);
          } else {
            this.subscriptions.delete(topic);
            logger.info({ topic }, 'Unsubscribed from MQTT topic');
            resolve();
          }
        });
      });
    }
  }

  /**
   * Publish to a heating topic
   * @param {string} zone - Zone/room identifier
   * @param {Object} command - Command to send
   * @returns {Promise<void>}
   */
  async publishHeatingCommand(zone, command) {
    const topic = resolveTopic(mqttConfig.topics.heating.command, { zone });
    return this.publish(topic, command);
  }

  /**
   * Subscribe to heating status updates
   * @param {Function} handler - Message handler
   * @returns {Promise<void>}
   */
  async subscribeToHeatingStatus(handler) {
    const topic = mqttConfig.topics.heating.all;
    return this.subscribe(topic, handler);
  }

  /**
   * Subscribe to sensor updates
   * @param {Function} handler - Message handler
   * @returns {Promise<void>}
   */
  async subscribeToSensors(handler) {
    const topic = mqttConfig.topics.sensors.all;
    return this.subscribe(topic, handler);
  }

  /**
   * Publish system heartbeat
   * @returns {Promise<void>}
   */
  async publishHeartbeat() {
    const topic = mqttConfig.topics.system.heartbeat;
    return this.publish(topic, {
      timestamp: new Date().toISOString(),
      status: 'alive',
      uptime: process.uptime(),
    });
  }

  /**
   * Get connection status and metrics
   * @returns {Object}
   */
  getStatus() {
    return {
      isConnected: this.isConnected,
      isConnecting: this.isConnecting,
      brokerUrl: mqttConfig.brokerUrl,
      clientId: mqttConfig.clientId,
      subscriptionCount: this.subscriptions.size,
      subscriptions: Array.from(this.subscriptions.keys()),
      reconnectAttempts: this.reconnectAttempts,
      metrics: { ...this.metrics },
    };
  }

  // --- Private methods ---

  /**
   * Route message to topic-specific handlers
   * @param {string} topic - Message topic
   * @param {*} message - Parsed message
   * @param {Object} packet - MQTT packet
   * @private
   */
  _routeMessage(topic, message, packet) {
    // Direct match
    if (this.subscriptions.has(topic)) {
      for (const handler of this.subscriptions.get(topic)) {
        try {
          handler(message, topic, packet);
        } catch (error) {
          logger.error({ topic, error: error.message }, 'Error in MQTT message handler');
        }
      }
    }

    // Check wildcard subscriptions
    for (const [pattern, handlers] of this.subscriptions) {
      if (this._topicMatches(pattern, topic)) {
        for (const handler of handlers) {
          try {
            handler(message, topic, packet);
          } catch (error) {
            logger.error(
              { topic, pattern, error: error.message },
              'Error in MQTT wildcard handler'
            );
          }
        }
      }
    }
  }

  /**
   * Check if a topic matches a pattern (supports + and # wildcards)
   * @param {string} pattern - Subscription pattern
   * @param {string} topic - Actual topic
   * @returns {boolean}
   * @private
   */
  _topicMatches(pattern, topic) {
    if (pattern === topic) return true;
    if (!pattern.includes('+') && !pattern.includes('#')) return false;

    const patternParts = pattern.split('/');
    const topicParts = topic.split('/');

    for (let i = 0; i < patternParts.length; i++) {
      const patternPart = patternParts[i];

      // Multi-level wildcard matches everything after
      if (patternPart === '#') {
        return true;
      }

      // Single-level wildcard matches any single level
      if (patternPart === '+') {
        if (i >= topicParts.length) return false;
        continue;
      }

      // Exact match required
      if (patternPart !== topicParts[i]) {
        return false;
      }
    }

    // Pattern must match entire topic
    return patternParts.length === topicParts.length;
  }

  /**
   * Re-subscribe to all topics after reconnection
   * @private
   */
  _resubscribeAll() {
    if (this.subscriptions.size === 0) return;

    logger.info(
      { count: this.subscriptions.size },
      'Re-subscribing to topics after reconnection...'
    );

    for (const topic of this.subscriptions.keys()) {
      this.client.subscribe(topic, { qos: mqttConfig.defaultQos }, (error) => {
        if (error) {
          logger.error({ topic, error: error.message }, 'Failed to re-subscribe to topic');
        } else {
          logger.debug({ topic }, 'Re-subscribed to topic');
        }
      });
    }
  }
}

// Export singleton instance
module.exports = new MqttClient();
