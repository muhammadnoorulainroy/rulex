/**
 * Scheduler API Routes
 * Endpoints for managing scheduled rules
 */

const express = require('express');
const router = express.Router();
const timeService = require('../services/time');
const logger = require('../utils/logger');

/**
 * GET /api/scheduler/status
 * Get scheduler and queue status
 */
router.get('/status', async (req, res) => {
  try {
    const stats = await timeService.getStats();
    const scheduledRules = await timeService.getScheduledRules();

    res.json({
      status: 'running',
      queue: stats,
      scheduledRules: scheduledRules.length,
      rules: scheduledRules,
    });
  } catch (error) {
    logger.error({ error: error.message }, 'Failed to get scheduler status');
    res.status(500).json({
      error: 'Failed to get scheduler status',
      message: error.message,
    });
  }
});

/**
 * GET /api/scheduler/sun-times
 * Get sun times for a location
 */
router.get('/sun-times', (req, res) => {
  try {
    const { location } = req.query;
    if (!location) {
      return res.status(400).json({ error: 'Location is required' });
    }

    const times = timeService.getSunTimes(location);
    res.json(times);
  } catch (error) {
    logger.error({ error: error.message, location: req.query.location }, 'Failed to get sun times');
    res.status(500).json({
      error: 'Failed to get sun times',
      message: error.message,
    });
  }
});

/**
 * POST /api/scheduler/test-schedule
 * Test schedule configuration (doesn't actually schedule)
 */
router.post('/test-schedule', (req, res) => {
  try {
    const { triggerId, config } = req.body;

    if (!triggerId || !config) {
      return res.status(400).json({ error: 'triggerId and config are required' });
    }

    // Find the trigger
    const trigger = timeService.triggers.find((t) => t.id === triggerId);
    if (!trigger) {
      return res.status(400).json({ error: `Unknown trigger: ${triggerId}` });
    }

    // Get schedule config without actually scheduling
    const scheduleInfo = timeService.getScheduleConfig(trigger, config);

    res.json({
      trigger: triggerId,
      config,
      schedule: scheduleInfo,
    });
  } catch (error) {
    logger.error({ error: error.message }, 'Failed to test schedule');
    res.status(400).json({
      error: 'Invalid schedule configuration',
      message: error.message,
    });
  }
});

module.exports = router;
