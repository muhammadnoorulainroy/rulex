/**
 * EMSE Building MQTT Client
 * Dedicated client for the EMSE Espace Fauriel building's MQTT broker.
 * Subscribes to thermostat temperature and setpoint topics, and publishes
 * setpoint commands to control room heaters.
 *
 * Separate from the local mqttClient to keep concerns isolated:
 * - Local broker: ESP32/IoT device communication
 * - EMSE broker: Building KNX heating system
 *
 * @module mqtt/emseClient
 */

const mqtt = require('mqtt');
const { EventEmitter } = require('events');
const logger = require('../utils/logger').child({ module: 'emse-mqtt' });
const {
  emseConfig,
  temperatureTopic,
  setpointTopic,
  encodeSetpoint,
  decodeSetpoint,
  isConfigured,
  addRoom: addRoomToConfig,
  removeRoom: removeRoomFromConfig,
  parseRoomId,
} = require('../config/emse.config');

/** @type {Map<string, Object>} roomId -> heater state */
const heaterState = new Map();

class EmseClient extends EventEmitter {
  constructor() {
    super();

    /** @type {mqtt.MqttClient|null} */
    this.client = null;

    /** @type {boolean} */
    this.isConnected = false;

    /** @type {boolean} */
    this.isConnecting = false;

    this.on('error', () => {});
  }

  /**
   * Connect to the EMSE MQTT broker and subscribe to configured rooms
   * @returns {Promise<void>}
   */
  async connect() {
    if (this.isConnected || this.isConnecting) return;

    if (!isConfigured()) {
      logger.warn('EMSE MQTT not configured — skipping connection');
      return;
    }

    this.isConnecting = true;

    return new Promise((resolve, reject) => {
      const options = {
        clientId: emseConfig.clientId,
        clean: true,
        connectTimeout: emseConfig.connectTimeout,
        reconnectPeriod: emseConfig.reconnectPeriod,
        keepalive: emseConfig.keepalive,
      };

      logger.info(
        { brokerUrl: emseConfig.brokerUrl, rooms: emseConfig.rooms.map((r) => r.id) },
        'Connecting to EMSE MQTT broker...'
      );

      this.client = mqtt.connect(emseConfig.brokerUrl, options);

      this.client.on('connect', () => {
        this.isConnected = true;
        this.isConnecting = false;

        logger.info({ brokerUrl: emseConfig.brokerUrl }, 'Connected to EMSE MQTT broker');

        this._subscribeToRooms();
        this.emit('connected');
        resolve();
      });

      this.client.on('error', (error) => {
        logger.error({ error: error.message, code: error.code }, 'EMSE MQTT connection error');

        if (this.isConnecting) {
          this.isConnecting = false;
          this.client.end(true);
          this.client = null;
          reject(error);
          return;
        }

        this.emit('error', error);
      });

      this.client.on('close', () => {
        const wasConnected = this.isConnected;
        this.isConnected = false;
        if (wasConnected) {
          logger.warn('Disconnected from EMSE MQTT broker');
          this.emit('disconnected');
        }
      });

      this.client.on('reconnect', () => {
        logger.info('Attempting to reconnect to EMSE MQTT broker...');
      });

      this.client.on('message', (topic, payload) => {
        this._handleMessage(topic, payload);
      });

      setTimeout(() => {
        if (this.isConnecting) {
          this.isConnecting = false;
          const err = new Error('EMSE MQTT connection timeout');
          logger.error(err.message);
          if (this.client) {
            this.client.end(true);
            this.client = null;
          }
          reject(err);
        }
      }, emseConfig.connectTimeout + 5000);
    });
  }

  /**
   * Disconnect from the EMSE broker
   * @returns {Promise<void>}
   */
  async disconnect() {
    if (!this.client) return;

    return new Promise((resolve) => {
      logger.info('Disconnecting from EMSE MQTT broker...');
      this.client.end(false, {}, () => {
        this.isConnected = false;
        this.isConnecting = false;
        this.client = null;
        logger.info('Disconnected from EMSE MQTT broker');
        resolve();
      });
    });
  }

  /**
   * Publish a setpoint command to a room's heater
   * @param {string} roomId - e.g. "2ET/230"
   * @param {number} level - Setpoint level 1-5
   * @returns {Promise<Object>}
   */
  async setHeatingSetpoint(roomId, level) {
    if (!this.isConnected) {
      throw new Error('EMSE MQTT client not connected');
    }

    const parts = roomId.split('/');
    if (parts.length !== 2) throw new Error(`Invalid room ID: ${roomId}`);

    const [storey, room] = parts;
    const byteValue = encodeSetpoint(level);
    const topic = setpointTopic(storey, room);

    // Send encoded byte value as text (e.g., "132" not raw byte)
    const payload = Buffer.from(String(byteValue));

    return new Promise((resolve, reject) => {
      this.client.publish(topic, payload, { qos: 1 }, (error) => {
        if (error) {
          logger.error({ topic, level, error: error.message }, 'Failed to publish setpoint');
          reject(error);
          return;
        }

        const state = this._getOrCreateState(roomId);
        state.lastSetpointLevel = level;
        state.lastSetpointByte = byteValue;
        state.lastSetpointAt = new Date().toISOString();

        logger.info({ roomId, level, byteValue, topic }, 'Heating mode published');

        resolve({
          success: true,
          roomId,
          level,
          byteValue,
          topic,
          timestamp: state.lastSetpointAt,
        });
      });
    });
  }

  /**
   * Get heater state for a specific room
   * @param {string} roomId - e.g. "2ET/230"
   * @returns {Object|null}
   */
  getHeaterState(roomId) {
    return heaterState.get(roomId) || null;
  }

  /**
   * Get heater state for all configured rooms
   * @returns {Object}
   */
  getAllHeaterStates() {
    const result = {};
    for (const [roomId, state] of heaterState) {
      result[roomId] = { ...state };
    }
    return result;
  }

  /**
   * Get configured rooms list
   * @returns {Array<Object>}
   */
  getConfiguredRooms() {
    return emseConfig.rooms.map((r) => ({
      id: r.id,
      storey: r.storey,
      room: r.room,
      label: `Room ${r.room} (Floor ${r.storey})`,
      state: heaterState.get(r.id) || null,
    }));
  }

  /**
   * Get connection status
   * @returns {Object}
   */
  getStatus() {
    return {
      isConnected: this.isConnected,
      brokerUrl: emseConfig.brokerUrl,
      configuredRooms: emseConfig.rooms.length,
      rooms: this.getConfiguredRooms(),
    };
  }

  /**
   * Add a room at runtime: updates config, subscribes to MQTT, creates state.
   * @param {string} roomId - e.g. "2ET/232"
   * @returns {{ success: boolean, roomId: string, alreadyExists?: boolean }}
   */
  addRoom(roomId) {
    const parsed = parseRoomId(roomId);
    if (!parsed) throw new Error(`Invalid room ID format: ${roomId}`);

    const entry = addRoomToConfig(roomId);
    if (!entry) {
      return { success: true, roomId, alreadyExists: true };
    }

    if (this.isConnected && this.client) {
      this._subscribeRoom(entry);
    }

    this._getOrCreateState(roomId);
    this.emit('roomAdded', { roomId });

    return { success: true, roomId };
  }

  /**
   * Remove a room at runtime: unsubscribes from MQTT, removes state, updates config.
   * @param {string} roomId - e.g. "2ET/232"
   * @returns {{ success: boolean, roomId: string }}
   */
  removeRoom(roomId) {
    const parsed = parseRoomId(roomId);
    if (!parsed) throw new Error(`Invalid room ID format: ${roomId}`);

    const removed = removeRoomFromConfig(roomId);
    if (!removed) {
      return { success: false, roomId, error: 'Room not found' };
    }

    if (this.isConnected && this.client) {
      const tempTopic = temperatureTopic(parsed.storey, parsed.room);
      const spTopic = setpointTopic(parsed.storey, parsed.room);
      this.client.unsubscribe([tempTopic, spTopic], (err) => {
        if (err) {
          logger.error({ roomId, error: err.message }, 'Failed to unsubscribe from room');
        } else {
          logger.info({ roomId }, 'Unsubscribed from EMSE room');
        }
      });
    }

    heaterState.delete(roomId);
    this.emit('roomRemoved', { roomId });

    return { success: true, roomId };
  }

  // --- Private ---

  _subscribeRoom(room) {
    const tempTopic = temperatureTopic(room.storey, room.room);
    const spTopic = setpointTopic(room.storey, room.room);

    this.client.subscribe([tempTopic, spTopic], { qos: 0 }, (err) => {
      if (err) {
        logger.error({ roomId: room.id, error: err.message }, 'Failed to subscribe to room topics');
      } else {
        logger.info({ roomId: room.id, topics: [tempTopic, spTopic] }, 'Subscribed to EMSE room');
      }
    });

    this._getOrCreateState(room.id);
  }

  _subscribeToRooms() {
    for (const room of emseConfig.rooms) {
      this._subscribeRoom(room);
    }
  }

  _handleMessage(topic, payload) {
    const roomInfo = this._parseTopicRoom(topic);
    if (!roomInfo) return;

    const { roomId, type } = roomInfo;
    const state = this._getOrCreateState(roomId);

    if (type === 'temperature') {
      const value = parseFloat(payload.toString());
      if (isNaN(value)) {
        logger.warn({ topic, raw: payload.toString() }, 'Invalid temperature value from EMSE');
        return;
      }

      state.currentTemperature = value;
      state.lastTemperatureAt = new Date().toISOString();

      state.temperatureHistory.unshift({ value, timestamp: state.lastTemperatureAt });
      if (state.temperatureHistory.length > 50) state.temperatureHistory.pop();

      logger.debug({ roomId, temperature: value }, 'EMSE temperature update');

      this.emit('temperature', { roomId, temperature: value, timestamp: state.lastTemperatureAt });
    } else if (type === 'setpoint') {
      const raw = payload[0];
      if (raw === undefined) return;

      const level = decodeSetpoint(raw);
      state.currentSetpointByte = raw;
      state.currentSetpointLevel = level;
      state.lastSetpointReadAt = new Date().toISOString();

      logger.debug({ roomId, byte: raw, level }, 'EMSE setpoint update');

      this.emit('setpoint', { roomId, byte: raw, level, timestamp: state.lastSetpointReadAt });
    }
  }

  /**
   * Parse room info from an EMSE topic string
   * @param {string} topic - e.g. "emse/fayol/2ET/230/temperature/current"
   * @returns {{ roomId: string, type: string } | null}
   */
  _parseTopicRoom(topic) {
    const base = emseConfig.topicBase + '/';
    if (!topic.startsWith(base)) return null;

    const rest = topic.slice(base.length);
    const parts = rest.split('/');
    // parts: ["2ET", "230", "temperature", "current"] or ["2ET", "230", "temperature", "setpoint"]
    if (parts.length < 4 || parts[2] !== 'temperature') return null;

    const roomId = `${parts[0]}/${parts[1]}`;
    const type = parts[3] === 'setpoint' ? 'setpoint' : 'temperature';

    return { roomId, type };
  }

  _getOrCreateState(roomId) {
    if (!heaterState.has(roomId)) {
      heaterState.set(roomId, {
        currentTemperature: null,
        lastTemperatureAt: null,
        currentSetpointByte: null,
        currentSetpointLevel: null,
        lastSetpointReadAt: null,
        lastSetpointLevel: null,
        lastSetpointByte: null,
        lastSetpointAt: null,
        temperatureHistory: [],
      });
    }
    return heaterState.get(roomId);
  }
}

module.exports = new EmseClient();
