/**
 * EMSE Building MQTT Configuration
 * Connection settings for the EMSE Espace Fauriel building's
 * KNX heating system exposed via MQTT.
 *
 * Rooms can be seeded via EMSE_ROOMS env var and added/removed at
 * runtime through the API.  Runtime changes are persisted to a JSON
 * file so they survive server restarts.
 *
 * @module config/emse.config
 * @see {@link https://ci.mines-stetienne.fr/mqtt/} EMSE IoT data
 */

const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger').child({ module: 'emse-config' });

const ROOMS_FILE = path.resolve(__dirname, '../../data/emse-rooms.json');

/**
 * KNX HVAC Mode bitfield encoding for Hager TX320 thermostat.
 * Byte layout: bit 7 = active flag (0x80), bits 0–4 = mode selector.
 * Only one mode bit is set at a time.
 *
 * @see building-details.md §5.3 — KNX Device "TX320 Thermostat"
 */
const SETPOINT_LEVELS = {
  1: {
    byte: 129,
    binary: '10000001',
    label: 'Comfort',
    description: 'Comfort heating — target comfort temperature',
  },
  2: {
    byte: 130,
    binary: '10000010',
    label: 'Standby',
    description: 'Standby — reduced heating, room occupied',
  },
  3: {
    byte: 132,
    binary: '10000100',
    label: 'Economy (Night)',
    description: 'Economy mode — night / energy saving',
  },
  4: {
    byte: 136,
    binary: '10001000',
    label: 'Building Protection',
    description: 'Frost protection — minimum heating',
  },
  5: {
    byte: 144,
    binary: '10010000',
    label: 'Auto',
    description: 'Automatic — follows building schedule',
  },
};

function parseRoomId(roomId) {
  if (!roomId) return null;
  const parts = roomId.split('/');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  return { storey: parts[0], room: parts[1] };
}

function parseRooms(envValue) {
  if (!envValue) return [];
  return envValue
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean)
    .map((room) => {
      const parsed = parseRoomId(room);
      if (!parsed) return null;
      return { storey: parsed.storey, room: parsed.room, id: room };
    })
    .filter(Boolean);
}

// --- Persistence ---

function loadPersistedRooms() {
  try {
    if (fs.existsSync(ROOMS_FILE)) {
      const raw = fs.readFileSync(ROOMS_FILE, 'utf-8');
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        return arr
          .map((id) => {
            const parsed = parseRoomId(id);
            if (!parsed) return null;
            return { storey: parsed.storey, room: parsed.room, id };
          })
          .filter(Boolean);
      }
    }
  } catch (err) {
    logger.warn({ error: err.message }, 'Could not load persisted rooms');
  }
  return [];
}

function persistRooms(rooms) {
  try {
    const dir = path.dirname(ROOMS_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      ROOMS_FILE,
      JSON.stringify(
        rooms.map((r) => r.id),
        null,
        2
      )
    );
  } catch (err) {
    logger.error({ error: err.message }, 'Could not persist rooms');
  }
}

// --- Merge env + persisted rooms (deduplicated) ---

function mergeRooms() {
  const envRooms = parseRooms(process.env.EMSE_ROOMS);
  const fileRooms = loadPersistedRooms();
  const seen = new Set();
  const merged = [];

  for (const r of [...envRooms, ...fileRooms]) {
    if (!seen.has(r.id)) {
      seen.add(r.id);
      merged.push(r);
    }
  }

  return merged;
}

const config = {
  brokerUrl: process.env.EMSE_MQTT_BROKER_URL || 'mqtt://193.49.165.77:1883',
  clientId: process.env.EMSE_MQTT_CLIENT_ID || `rulex-emse-${process.pid}`,

  httpLogBaseUrl: 'https://ci.mines-stetienne.fr/mqtt',

  connectTimeout: parseInt(process.env.EMSE_MQTT_CONNECT_TIMEOUT, 10) || 15000,
  reconnectPeriod: parseInt(process.env.EMSE_MQTT_RECONNECT_PERIOD, 10) || 10000,
  keepalive: parseInt(process.env.EMSE_MQTT_KEEPALIVE, 10) || 60,

  rooms: mergeRooms(),

  topicBase: 'emse/fayol',

  setpointLevels: SETPOINT_LEVELS,
};

// --- Topic builders ---

function temperatureTopic(storey, room) {
  return `${config.topicBase}/${storey}/${room}/temperature/current`;
}

function setpointTopic(storey, room) {
  return `${config.topicBase}/${storey}/${room}/temperature/setpoint`;
}

// --- Setpoint encoding/decoding ---

function encodeSetpoint(level) {
  const entry = SETPOINT_LEVELS[level];
  if (!entry) throw new Error(`Invalid setpoint level: ${level}. Must be 1-5.`);
  return entry.byte;
}

function decodeSetpoint(byteValue) {
  // Handle simplified mode numbers (1-5) from CSV logs
  if (byteValue >= 1 && byteValue <= 5 && Number.isInteger(byteValue)) {
    return byteValue;
  }

  // Handle full KNX encoded byte values (129-144) from live MQTT
  for (const [level, entry] of Object.entries(SETPOINT_LEVELS)) {
    if (entry.byte === byteValue) return parseInt(level, 10);
  }

  return null;
}

// --- HTTP log URLs ---

function temperatureLogUrl(storey, room) {
  return `${config.httpLogBaseUrl}/${config.topicBase}/${storey}/${room}/temperature/current/log.csv`;
}

function setpointLogUrl(storey, room) {
  return `${config.httpLogBaseUrl}/${config.topicBase}/${storey}/${room}/temperature/setpoint/log.csv`;
}

// --- Dynamic room management ---

/**
 * Add a room to the configuration. Returns the room object, or null if
 * already present or invalid.
 */
function addRoom(roomId) {
  const parsed = parseRoomId(roomId);
  if (!parsed) return null;

  if (config.rooms.some((r) => r.id === roomId)) {
    return null;
  }

  const entry = { storey: parsed.storey, room: parsed.room, id: roomId };
  config.rooms.push(entry);
  persistRooms(config.rooms);

  logger.info({ roomId }, 'Room added to EMSE config');
  return entry;
}

/**
 * Remove a room from the configuration. Returns true if removed.
 */
function removeRoom(roomId) {
  const idx = config.rooms.findIndex((r) => r.id === roomId);
  if (idx === -1) return false;

  config.rooms.splice(idx, 1);
  persistRooms(config.rooms);

  logger.info({ roomId }, 'Room removed from EMSE config');
  return true;
}

function isConfigured() {
  return !!config.brokerUrl && config.rooms.length > 0;
}

module.exports = {
  emseConfig: config,
  temperatureTopic,
  setpointTopic,
  temperatureLogUrl,
  setpointLogUrl,
  encodeSetpoint,
  decodeSetpoint,
  parseRoomId,
  addRoom,
  removeRoom,
  isConfigured,
  SETPOINT_LEVELS,
};
