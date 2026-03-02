/**
 * Weather Controller
 * Handles HTTP requests for weather data
 */

const asyncHandler = require('../../utils/asyncHandler');
const serviceRegistry = require('../../core/serviceRegistry');
const { NotFoundError, BadRequestError } = require('../../utils/errors');
const logger = require('../../utils/logger');
const { weatherConditionPoller } = require('../../services/weather/weatherConditionPoller');

/**
 * Get current weather data
 * GET /api/weather/current
 * Query params: location (optional)
 */
exports.getCurrentWeather = asyncHandler(async (req, res) => {
  const weatherService = serviceRegistry.getService('weather');

  if (!weatherService) {
    throw new NotFoundError('Weather service');
  }

  if (!weatherService.isConfigured()) {
    throw new BadRequestError('Weather service is not configured. Please set OPENWEATHER_API_KEY.');
  }

  const location = req.query.location;

  try {
    const weatherData = await weatherService.fetchData(location);

    res.json({
      success: true,
      data: weatherData,
    });
  } catch (error) {
    logger.error({ error: error.message, location }, 'Failed to fetch weather data');

    if (error.message.includes('Location not found')) {
      throw new BadRequestError(error.message);
    }

    throw error;
  }
});

/**
 * Get all available weather triggers
 * GET /api/weather/triggers
 */
exports.getTriggers = asyncHandler(async (req, res) => {
  const weatherService = serviceRegistry.getService('weather');

  if (!weatherService) {
    throw new NotFoundError('Weather service');
  }

  res.json({
    success: true,
    data: weatherService.triggers,
    count: weatherService.triggers.length,
  });
});

/**
 * Get a specific trigger by ID
 * GET /api/weather/triggers/:triggerId
 */
exports.getTriggerById = asyncHandler(async (req, res) => {
  const weatherService = serviceRegistry.getService('weather');

  if (!weatherService) {
    throw new NotFoundError('Weather service');
  }

  const trigger = weatherService.getTrigger(req.params.triggerId);

  if (!trigger) {
    throw new NotFoundError('Trigger', req.params.triggerId);
  }

  res.json({
    success: true,
    data: trigger,
  });
});

/**
 * Evaluate a trigger condition against current weather
 * POST /api/weather/evaluate
 * Body: { triggerId, config: { operator, value }, location? }
 */
exports.evaluateTrigger = asyncHandler(async (req, res) => {
  const weatherService = serviceRegistry.getService('weather');

  if (!weatherService) {
    throw new NotFoundError('Weather service');
  }

  const { triggerId, config, location } = req.body;

  if (!triggerId || !config) {
    throw new BadRequestError('triggerId and config are required');
  }

  const trigger = weatherService.getTrigger(triggerId);
  if (!trigger) {
    throw new NotFoundError('Trigger', triggerId);
  }

  // Fetch current weather
  const weatherData = await weatherService.fetchData(location);

  // Evaluate the trigger
  const result = weatherService.evaluateTrigger(triggerId, config, weatherData);

  res.json({
    success: true,
    data: {
      triggerId,
      config,
      location: weatherData.location,
      currentValue: weatherData.raw[trigger.field],
      result,
      weatherData,
    },
  });
});

/**
 * Geocode a location
 * GET /api/weather/geocode
 * Query params: location (required)
 */
exports.geocode = asyncHandler(async (req, res) => {
  const weatherService = serviceRegistry.getService('weather');

  if (!weatherService) {
    throw new NotFoundError('Weather service');
  }

  const { location } = req.query;

  if (!location) {
    throw new BadRequestError('location query parameter is required');
  }

  try {
    const coords = await weatherService.geocode(location);

    res.json({
      success: true,
      data: coords,
    });
  } catch (error) {
    if (error.message.includes('Location not found')) {
      throw new BadRequestError(error.message);
    }
    throw error;
  }
});

/**
 * Get weather service cache statistics
 * GET /api/weather/cache/stats
 */
exports.getCacheStats = asyncHandler(async (req, res) => {
  const weatherService = serviceRegistry.getService('weather');

  if (!weatherService) {
    throw new NotFoundError('Weather service');
  }

  res.json({
    success: true,
    data: weatherService.getCacheStats(),
  });
});

/**
 * Get weather condition poller status
 * GET /api/weather/polling/status
 */
exports.getPollingStatus = asyncHandler(async (req, res) => {
  const status = weatherConditionPoller.getStatus();

  res.json({
    success: true,
    data: status,
  });
});

/**
 * Manually trigger a weather condition poll
 * POST /api/weather/polling/trigger
 */
exports.triggerPoll = asyncHandler(async (req, res) => {
  logger.info('Manual weather condition poll triggered via API');

  const status = await weatherConditionPoller.triggerPoll();

  res.json({
    success: true,
    message: 'Weather condition poll triggered',
    data: status,
  });
});
