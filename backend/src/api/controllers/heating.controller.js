/**
 * Heating Controller
 * API endpoints for EMSE building heater status and control.
 */

const asyncHandler = require('../../utils/asyncHandler');
const logger = require('../../utils/logger');
const axios = require('axios');
const emseClient = require('../../mqtt/emseClient');
const {
  SETPOINT_LEVELS,
  parseRoomId,
  temperatureLogUrl,
  setpointLogUrl,
  decodeSetpoint,
} = require('../../config/emse.config');

/**
 * GET /api/heating/rooms
 * List all configured EMSE rooms with their current heater state
 */
exports.getRooms = asyncHandler(async (_req, res) => {
  const rooms = emseClient.getConfiguredRooms();

  res.json({
    success: true,
    connected: emseClient.isConnected,
    count: rooms.length,
    rooms,
  });
});

/**
 * GET /api/heating/status/:roomId
 * Get heater status for a specific room (e.g. /api/heating/status/2ET/230)
 */
exports.getHeaterStatus = asyncHandler(async (req, res) => {
  const roomId = `${req.params.storey}/${req.params.room}`;

  const parsed = parseRoomId(roomId);
  if (!parsed) {
    return res.status(400).json({
      success: false,
      error: 'Invalid room ID format. Expected: storey/room (e.g. 2ET/230)',
    });
  }

  const state = emseClient.getHeaterState(roomId);

  res.json({
    success: true,
    roomId,
    connected: emseClient.isConnected,
    state: state || {
      currentTemperature: null,
      currentSetpointLevel: null,
      lastTemperatureAt: null,
      lastSetpointAt: null,
    },
  });
});

/**
 * POST /api/heating/setpoint
 * Set the heating setpoint for an EMSE room
 * Body: { room: "2ET/230", level: 3 }
 */
exports.setSetpoint = asyncHandler(async (req, res) => {
  const { room, level } = req.body;

  if (!room) {
    return res.status(400).json({ success: false, error: 'room is required (e.g. "2ET/230")' });
  }

  const parsed = parseRoomId(room);
  if (!parsed) {
    return res.status(400).json({
      success: false,
      error: 'Invalid room ID format. Expected: storey/room (e.g. 2ET/230)',
    });
  }

  const numLevel = parseInt(level, 10);
  if (!numLevel || numLevel < 1 || numLevel > 5) {
    return res.status(400).json({
      success: false,
      error: 'level must be 1-5',
    });
  }

  if (!emseClient.isConnected) {
    return res.status(503).json({
      success: false,
      error: 'EMSE MQTT broker not connected. Only available on campus Wi-Fi.',
    });
  }

  const result = await emseClient.setHeatingSetpoint(room, numLevel);

  logger.info({ room, level: numLevel }, 'Heating mode set via API');

  res.json({
    success: true,
    message: `Heating mode set to level ${numLevel} for room ${room}`,
    data: result,
  });
});

/**
 * GET /api/heating/setpoint-levels
 * Return the available setpoint levels for the EMSE system
 */
exports.getSetpointLevels = asyncHandler(async (_req, res) => {
  const levels = Object.entries(SETPOINT_LEVELS).map(([level, info]) => ({
    level: parseInt(level, 10),
    label: info.label,
    description: info.description,
    byte: info.byte,
    binary: info.binary,
  }));

  res.json({
    success: true,
    levels,
  });
});

/**
 * GET /api/heating/emse-status
 * Get full EMSE connection status
 */
exports.getEmseStatus = asyncHandler(async (_req, res) => {
  res.json({
    success: true,
    ...emseClient.getStatus(),
  });
});

/**
 * POST /api/heating/rooms
 * Add a new EMSE room to monitor/control
 * Body: { room: "2ET/232" }
 */
exports.addRoom = asyncHandler(async (req, res) => {
  const { room } = req.body;

  if (!room) {
    return res.status(400).json({
      success: false,
      error: 'room is required (e.g. "2ET/232")',
    });
  }

  const parsed = parseRoomId(room);
  if (!parsed) {
    return res.status(400).json({
      success: false,
      error: 'Invalid room ID format. Expected: storey/room (e.g. 2ET/232)',
    });
  }

  const result = emseClient.addRoom(room);

  if (result.alreadyExists) {
    return res.json({
      success: true,
      message: `Room ${room} already configured`,
      alreadyExists: true,
    });
  }

  logger.info({ room }, 'Room added via API');

  res.status(201).json({
    success: true,
    message: `Room ${room} added and subscribed`,
    room: result,
  });
});

/**
 * DELETE /api/heating/rooms/:storey/:room
 * Remove an EMSE room
 */
exports.removeRoom = asyncHandler(async (req, res) => {
  const roomId = `${req.params.storey}/${req.params.room}`;

  const parsed = parseRoomId(roomId);
  if (!parsed) {
    return res.status(400).json({
      success: false,
      error: 'Invalid room ID format',
    });
  }

  const result = emseClient.removeRoom(roomId);

  if (!result.success) {
    return res.status(404).json({
      success: false,
      error: `Room ${roomId} not found`,
    });
  }

  logger.info({ roomId }, 'Room removed via API');

  res.json({
    success: true,
    message: `Room ${roomId} removed and unsubscribed`,
  });
});

/**
 * GET /api/heating/history/:storey/:room
 * Fetch historical temperature CSV from the EMSE HTTP endpoint and return parsed JSON.
 * Query: ?limit=200&type=temperature|setpoint
 */
exports.getHistory = asyncHandler(async (req, res) => {
  const roomId = `${req.params.storey}/${req.params.room}`;
  const parsed = parseRoomId(roomId);
  if (!parsed) {
    return res.status(400).json({
      success: false,
      error: 'Invalid room ID format. Expected: storey/room (e.g. 2ET/232)',
    });
  }

  const type = req.query.type || 'temperature';
  const limit = Math.min(parseInt(req.query.limit, 10) || 200, 5000);

  const url =
    type === 'setpoint'
      ? setpointLogUrl(parsed.storey, parsed.room)
      : temperatureLogUrl(parsed.storey, parsed.room);

  logger.info({ roomId, type, url }, 'Fetching EMSE historical data');

  try {
    const response = await axios.get(url, { timeout: 15000 });

    const csvText = response.data;
    const lines = csvText.trim().split('\n').filter(Boolean);

    const tail = lines.slice(-limit);

    const data = tail
      .map((line) => {
        const commaIdx = line.indexOf(',');
        if (commaIdx === -1) return null;
        const timestamp = line.slice(0, commaIdx).trim();
        const rawValue = line.slice(commaIdx + 1).trim();
        const value = parseFloat(rawValue);
        if (isNaN(value)) return { timestamp, value: rawValue };

        const entry = { timestamp, value };
        if (type === 'setpoint') {
          const level = decodeSetpoint(value);
          entry.level = level;
          entry.label = level ? SETPOINT_LEVELS[level]?.label : `Unknown (byte ${value})`;
        }
        return entry;
      })
      .filter(Boolean);

    res.json({
      success: true,
      roomId,
      type,
      url,
      totalLines: lines.length,
      returned: data.length,
      data,
    });
  } catch (err) {
    logger.error({ roomId, url, error: err.message }, 'Failed to fetch EMSE history');
    res.status(502).json({
      success: false,
      error: `Failed to fetch data from EMSE: ${err.message}`,
      url,
    });
  }
});
