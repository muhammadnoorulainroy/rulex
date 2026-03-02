/**
 * Heating Routes
 * Endpoints for EMSE building heater status and control
 * /api/heating
 */

const router = require('express').Router();
const heatingController = require('../controllers/heating.controller');

// GET /api/heating/rooms — list configured EMSE rooms
router.get('/rooms', heatingController.getRooms);

// GET /api/heating/setpoint-levels — available setpoint levels
router.get('/setpoint-levels', heatingController.getSetpointLevels);

// GET /api/heating/emse-status — full EMSE connection status
router.get('/emse-status', heatingController.getEmseStatus);

// GET /api/heating/status/:storey/:room — heater status for a room
router.get('/status/:storey/:room', heatingController.getHeaterStatus);

// GET /api/heating/history/:storey/:room — historical CSV data from EMSE HTTP
router.get('/history/:storey/:room', heatingController.getHistory);

// POST /api/heating/setpoint — set heating setpoint
router.post('/setpoint', heatingController.setSetpoint);

// POST /api/heating/rooms — add a room
router.post('/rooms', heatingController.addRoom);

// DELETE /api/heating/rooms/:storey/:room — remove a room
router.delete('/rooms/:storey/:room', heatingController.removeRoom);

module.exports = router;
