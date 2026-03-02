// Weather service - OpenWeatherMap API triggers

const BaseService = require('../../core/BaseService');
const { triggers, evaluateTrigger } = require('./triggers');
const weatherClient = require('./weatherClient');
const logger = require('../../utils/logger');
const { validateConfig, isConfigured } = require('../../config/weather.config');

class WeatherService extends BaseService {
  constructor() {
    super({
      id: 'weather',
      name: 'Weather Service',
      description: 'Weather data and triggers from OpenWeatherMap API',
      serviceType: 'WEATHER',
      protocol: 'HTTP',
    });

    this.triggers = triggers;
    this.actions = [];
  }

  _resolveLocation(loc) {
    if (!loc) return undefined;
    if (typeof loc === 'string') return loc;
    const longitude = loc.lng ?? loc.lon;
    if (loc.lat !== undefined && longitude !== undefined) {
      return loc.name || `${loc.lat},${longitude}`;
    }
    return String(loc);
  }

  async fetchData(location) {
    return await weatherClient.fetchCurrentWeather(this._resolveLocation(location));
  }

  async fetch(location) {
    const weather = await this.fetchData(location);
    const userLocationName = typeof location === 'object' ? location.name : null;

    return {
      temperature: weather.temperature.current,
      feelsLike: weather.temperature.feelsLike,
      tempMin: weather.temperature.min,
      tempMax: weather.temperature.max,
      humidity: weather.atmosphere.humidity,
      pressure: weather.atmosphere.pressure,
      windSpeed: weather.wind.speed,
      windDirection: weather.wind.direction,
      visibility: weather.visibility,
      clouds: weather.clouds,
      condition: weather.condition.main,
      conditionDetail: weather.condition.description,
      location: userLocationName || weather.location.name || this._resolveLocation(location),
      country: weather.location.country,
      sunrise: weather.sun.sunrise,
      sunset: weather.sun.sunset,
    };
  }

  async getTriggerData(triggerDef, config) {
    const loc = config.location || undefined;
    const weather = await this.fetchData(loc);
    const userLocationName = typeof loc === 'object' ? loc.name : null;

    return {
      triggerName: triggerDef.name,
      temperature: weather.temperature.current,
      feelsLike: weather.temperature.feelsLike,
      tempMin: weather.temperature.min,
      tempMax: weather.temperature.max,
      humidity: weather.atmosphere.humidity,
      pressure: weather.atmosphere.pressure,
      windSpeed: weather.wind.speed,
      windDirection: weather.wind.direction,
      visibility: weather.visibility,
      clouds: weather.clouds,
      condition: weather.condition.main,
      conditionDetail: weather.condition.description,
      location: userLocationName || weather.location.name || this._resolveLocation(loc),
      country: weather.location.country,
      sunrise: weather.sun.sunrise,
      sunset: weather.sun.sunset,
    };
  }

  getScheduleConfig(trigger, config) {
    const DEFAULT_TIMEZONE = process.env.DEFAULT_TIMEZONE || 'Europe/Paris';

    if (!config.time || !/^([01]?[0-9]|2[0-3]):[0-5][0-9]$/.test(config.time)) {
      throw new Error('Weather report trigger requires a valid time in HH:MM format (24-hour)');
    }

    const [hours, minutes] = config.time.split(':').map(Number);
    const cron = `0 ${minutes} ${hours} * * *`;

    return {
      scheduleType: 'cron',
      scheduleConfig: {
        cron,
        timezone: config.timezone || DEFAULT_TIMEZONE,
      },
    };
  }

  async geocode(location) {
    return await weatherClient.geocode(location);
  }

  evaluateTrigger(triggerId, config, weatherData) {
    const trigger = triggers.find((t) => t.id === triggerId);
    if (!trigger) {
      logger.error({ triggerId }, 'Unknown trigger ID');
      return false;
    }

    const result = evaluateTrigger(trigger, config, weatherData.raw);

    logger.debug(
      {
        triggerId,
        config,
        fieldValue: weatherData.raw[trigger.field],
        result,
      },
      'Trigger evaluated'
    );

    return result;
  }

  getTrigger(triggerId) {
    return triggers.find((t) => t.id === triggerId);
  }

  isConfigured() {
    return isConfigured();
  }

  async initialize() {
    const isValid = validateConfig();

    if (!isValid) {
      logger.warn('Weather service initialized with missing configuration');
      return;
    }

    logger.info('Weather service initialized');

    try {
      await weatherClient.fetchCurrentWeather();
      logger.info('Weather cache pre-warmed');
    } catch (error) {
      logger.warn({ error: error.message }, 'Failed to pre-warm weather cache');
    }
  }

  async shutdown() {
    weatherClient.clearCache();
    logger.info('Weather service shutdown');
  }

  getCacheStats() {
    return weatherClient.getCacheStats();
  }
}

module.exports = new WeatherService();
