/**
 * Heating Service
 *
 * Controls EMSE building heating modes via MQTT.
 * Publishes setpoint commands to the building's KNX heaters through
 * a dedicated MQTT connection (emseClient).
 *
 * Communication: Backend -> EMSE MQTT broker (heating setpoint commands)
 *                EMSE MQTT broker -> Backend (thermostat temperature & setpoint feedback)
 */

const BaseService = require('../../core/BaseService');
const logger = require('../../utils/logger');
const mqttClient = require('../../mqtt/mqttClient');
const emseClient = require('../../mqtt/emseClient');
const { mqttConfig } = require('../../config/mqtt.config');
const { SETPOINT_LEVELS } = require('../../config/emse.config');

// --- Internal State (heating feedback from EMSE MQTT) ---

/** @type {Map<string, Object>} Zone -> heating state */
const heatingState = new Map();

/** @type {boolean} */
let initialized = false;

// --- Helper Functions ---

function getZoneState(zone) {
  if (!heatingState.has(zone)) {
    heatingState.set(zone, {
      isOn: false,
      lastCommandAt: null,
      lastCommand: null,
      targetTemperature: null,
    });
  }
  return heatingState.get(zone);
}

function handleHeatingMessage(message, topic) {
  const topicParts = topic.split('/');
  if (topicParts.length < 4) return;

  const zone = topicParts[2];
  const messageType = topicParts[3];

  if (messageType === 'status') {
    const state = getZoneState(zone);
    if (message.isOn !== undefined) state.isOn = message.isOn;
    if (message.temperature !== undefined) state.currentTemperature = message.temperature;

    logger.debug({ zone, status: message }, 'Received heating status update');
  }
}

// --- Build dynamic schema options ---

const setpointEnumValues = Object.keys(SETPOINT_LEVELS).map(Number);
const setpointEnumLabels = Object.entries(SETPOINT_LEVELS).map(
  ([_level, l]) => `${l.label} (${l.byte})`
);

const { emseConfig } = require('../../config/emse.config');

function buildRoomEnums() {
  const values = emseConfig.rooms.map((r) => r.id);
  const labels = emseConfig.rooms.map((r) => `Room ${r.room} (Floor ${r.storey})`);
  return { values, labels };
}

// --- Service Class ---

class HeatingService extends BaseService {
  constructor() {
    super({
      id: 'heating',
      name: 'Heating Service',
      description: 'Controls EMSE building heating modes via MQTT. Sets heating modes for EMSE rooms.',
      serviceType: 'HEATING',
      protocol: 'MQTT',
      connectionConfig: {
        mqtt: {
          emseBroker: emseClient.isConnected
            ? emseConfig.brokerUrl
            : 'not connected',
        },
      },
    });

    this.triggers = [];
  }

  // Dynamic getter - room enum reflects the current EMSE config
  get actions() {
    const { values: roomEnumValues, labels: roomEnumLabels } = buildRoomEnums();

    return [
      {
        id: 'set_heating_setpoint',
        name: 'Set Heating Mode',
        description: 'Sets the heating mode (1-5) for an EMSE building room via MQTT',
        actionType: 'COMMAND',
        configSchema: {
          type: 'object',
          properties: {
            room: {
              type: 'string',
              description: 'EMSE building room',
              enum: roomEnumValues.length > 0 ? roomEnumValues : undefined,
              enumLabels: roomEnumLabels.length > 0 ? roomEnumLabels : undefined,
              placeholder: '2ET/230',
            },
            level: {
              type: 'number',
              description: 'Heating mode',
              enum: setpointEnumValues,
              enumLabels: setpointEnumLabels,
              minimum: 1,
              maximum: 5,
              default: 3,
            },
          },
          required: ['room', 'level'],
        },
      },
      {
        id: 'turn_heater_on',
        name: 'Turn Heater On',
        description: 'Sets heating to Comfort mode (129) for an EMSE building room',
        actionType: 'COMMAND',
        configSchema: {
          type: 'object',
          properties: {
            room: {
              type: 'string',
              description: 'EMSE building room',
              enum: roomEnumValues.length > 0 ? roomEnumValues : undefined,
              enumLabels: roomEnumLabels.length > 0 ? roomEnumLabels : undefined,
              placeholder: '2ET/230',
            },
          },
          required: ['room'],
        },
      },
      {
        id: 'turn_heater_off',
        name: 'Turn Heater Off',
        description: 'Sets heating to Economy mode (132) for an EMSE building room',
        actionType: 'COMMAND',
        configSchema: {
          type: 'object',
          properties: {
            room: {
              type: 'string',
              description: 'EMSE building room',
              enum: roomEnumValues.length > 0 ? roomEnumValues : undefined,
              enumLabels: roomEnumLabels.length > 0 ? roomEnumLabels : undefined,
              placeholder: '2ET/230',
            },
          },
          required: ['room'],
        },
      },
    ];
  }

  async executeAction(actionId, config) {
    logger.debug({ actionId, config }, 'Executing heating action');

    try {
      if (actionId === 'set_heating_setpoint') {
        const result = await emseClient.setHeatingSetpoint(config.room, config.level);
        logger.info({ room: config.room, level: config.level }, 'Heating mode set via EMSE MQTT');
        return {
          success: true,
          message: `Heating mode set to level ${config.level} for room ${config.room}`,
          ...result,
        };
      }

      if (actionId === 'turn_heater_on') {
        const result = await emseClient.setHeatingSetpoint(config.room, 1);
        logger.info({ room: config.room, mode: 'Comfort (129)' }, 'Heater turned ON via EMSE MQTT');
        return {
          success: true,
          message: `Heater turned ON (Comfort mode) for room ${config.room}`,
          ...result,
        };
      }

      if (actionId === 'turn_heater_off') {
        const result = await emseClient.setHeatingSetpoint(config.room, 3);
        logger.info(
          { room: config.room, mode: 'Economy (132)' },
          'Heater turned OFF via EMSE MQTT'
        );
        return {
          success: true,
          message: `Heater turned OFF (Economy mode) for room ${config.room}`,
          ...result,
        };
      }

      throw new Error(`Unknown heating action: ${actionId}`);
    } catch (error) {
      logger.error({ actionId, error: error.message }, 'Heating action failed');
      return { success: false, error: error.message };
    }
  }

  getTriggerData() {
    return null;
  }

  checkTrigger() {
    return { fired: false };
  }

  // --- EMSE Status Methods ---

  getHeaterState(roomId) {
    return emseClient.getHeaterState(roomId);
  }

  getAllHeaterStates() {
    return emseClient.getAllHeaterStates();
  }

  getEmseRooms() {
    return emseClient.getConfiguredRooms();
  }

  getZoneState(zone) {
    return getZoneState(zone);
  }

  getAllZonesState() {
    const zones = {};
    for (const [zone, state] of heatingState) {
      zones[zone] = { ...state };
    }
    return zones;
  }

  getStatus() {
    return {
      initialized,
      emseMqttConnected: emseClient.isConnected,
      zonesCount: heatingState.size,
      zones: this.getAllZonesState(),
      emse: emseClient.getStatus(),
    };
  }

  // --- Lifecycle ---

  async initialize() {
    if (initialized) {
      logger.warn('Heating service already initialized');
      return;
    }

    logger.info('Initializing Heating Service...');

    try {
      if (mqttClient.isConnected) {
        await mqttClient.subscribe(mqttConfig.topics.heating.all, handleHeatingMessage);
      }

      initialized = true;
      logger.info('Heating Service initialized (uses shared EMSE client)');
    } catch (error) {
      logger.error({ error: error.message }, 'Failed to initialize Heating Service');
    }
  }

  async shutdown() {
    logger.info('Shutting down Heating Service...');

    try {
      if (mqttClient.isConnected) {
        await mqttClient.unsubscribe(mqttConfig.topics.heating.all);
      }

      heatingState.clear();
      initialized = false;

      logger.info('Heating Service shutdown complete');
    } catch (error) {
      logger.error({ error: error.message }, 'Error during Heating Service shutdown');
    }
  }
}

module.exports = new HeatingService();
