/**
 * Time Service
 * Provides time-based triggers for rule automation
 */

const {
  scheduleRule,
  removeRuleSchedule,
  getScheduledRules,
  getQueueStats,
} = require('../../queues/ruleQueue');
const { getDelayUntilSunEvent, getLocationCoords, getSunTimes } = require('./sunCalculator');
const logger = require('../../utils/logger');

/**
 * Time Service Definition
 */
const timeService = {
  id: 'time',
  name: 'Time Service',
  description: 'Schedule rules to run at specific times, intervals, or sun events',
  version: '1.0.0',
  serviceType: 'TIME',
  protocol: 'INTERNAL',

  /**
   * Triggers provided by this service
   */
  triggers: [
    {
      id: 'interval',
      name: 'Every X Minutes',
      description: 'Trigger at regular intervals (minimum 1 minute)',
      triggerType: 'SCHEDULED',
      configSchema: {
        type: 'object',
        properties: {
          minutes: {
            type: 'integer',
            minimum: 1,
            maximum: 1440,
            description: 'Interval in minutes',
            placeholder: 10,
          },
        },
        required: ['minutes'],
      },
      provides: ['timestamp', 'interval'],
    },
    {
      id: 'daily',
      name: 'Daily at Time',
      description: 'Trigger once per day at a specific time',
      triggerType: 'SCHEDULED',
      configSchema: {
        type: 'object',
        properties: {
          time: {
            type: 'string',
            pattern: '^([01]?[0-9]|2[0-3]):[0-5][0-9]$',
            description: 'Time in HH:MM format (24-hour)',
            placeholder: '09:00',
          },
          timezone: {
            type: 'string',
            description: 'Timezone (e.g., Europe/Paris)',
            default: 'Europe/Paris',
          },
        },
        required: ['time'],
      },
      provides: ['timestamp', 'scheduledTime'],
    },
    {
      id: 'weekly',
      name: 'Weekly Schedule',
      description: 'Trigger on specific days of the week',
      triggerType: 'SCHEDULED',
      configSchema: {
        type: 'object',
        properties: {
          days: {
            type: 'array',
            items: {
              type: 'string',
              enum: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
            },
            description: 'Days to trigger',
            placeholder: ['MON', 'WED', 'FRI'],
          },
          time: {
            type: 'string',
            pattern: '^([01]?[0-9]|2[0-3]):[0-5][0-9]$',
            description: 'Time in HH:MM format (24-hour)',
            placeholder: '09:00',
          },
          timezone: {
            type: 'string',
            description: 'Timezone (e.g., Europe/Paris)',
            default: 'Europe/Paris',
          },
        },
        required: ['days', 'time'],
      },
      provides: ['timestamp', 'scheduledTime', 'dayOfWeek'],
    },
    {
      id: 'sunrise',
      name: 'At Sunrise',
      description: 'Trigger at sunrise for a location',
      triggerType: 'SCHEDULED',
      configSchema: {
        type: 'object',
        properties: {
          location: {
            type: 'string',
            description: 'Location name or "lat,lng"',
            placeholder: 'Saint-Etienne',
          },
          offsetMinutes: {
            type: 'integer',
            minimum: -120,
            maximum: 120,
            description: 'Minutes before (-) or after (+) sunrise',
            default: 0,
          },
        },
        required: ['location'],
      },
      provides: ['timestamp', 'sunriseTime', 'location'],
    },
    {
      id: 'sunset',
      name: 'At Sunset',
      description: 'Trigger at sunset for a location',
      triggerType: 'SCHEDULED',
      configSchema: {
        type: 'object',
        properties: {
          location: {
            type: 'string',
            description: 'Location name or "lat,lng"',
            placeholder: 'Saint-Etienne',
          },
          offsetMinutes: {
            type: 'integer',
            minimum: -120,
            maximum: 120,
            description: 'Minutes before (-) or after (+) sunset',
            default: 0,
          },
        },
        required: ['location'],
      },
      provides: ['timestamp', 'sunsetTime', 'location'],
    },
    {
      id: 'cron',
      name: 'Cron Expression',
      description: 'Advanced scheduling using cron syntax',
      triggerType: 'SCHEDULED',
      configSchema: {
        type: 'object',
        properties: {
          cron: {
            type: 'string',
            description: 'Cron expression (e.g., "0 */10 * * * *" for every 10 min)',
            placeholder: '0 0 * * *',
          },
          timezone: {
            type: 'string',
            description: 'Timezone',
            default: 'Europe/Paris',
          },
        },
        required: ['cron'],
      },
      provides: ['timestamp'],
    },
  ],

  actions: [],

  /**
   * Convert trigger config to Bull schedule config
   * @param {Object} trigger - Trigger definition
   * @param {Object} config - User's trigger config
   * @returns {{ scheduleType: string, scheduleConfig: Object }}
   */
  getScheduleConfig(trigger, config) {
    const triggerId = trigger.id;

    switch (triggerId) {
      case 'interval': {
        const intervalMs = config.minutes * 60 * 1000;
        return {
          scheduleType: 'interval',
          scheduleConfig: { intervalMs },
        };
      }

      case 'daily': {
        const [hours, minutes] = config.time.split(':').map(Number);
        // Run at the specified time at 0 seconds
        const cron = `0 ${minutes} ${hours} * * *`;
        return {
          scheduleType: 'cron',
          scheduleConfig: {
            cron,
            timezone: config.timezone || 'Europe/Paris',
          },
        };
      }

      case 'weekly': {
        const dayMap = {
          SUN: 0,
          MON: 1,
          TUE: 2,
          WED: 3,
          THU: 4,
          FRI: 5,
          SAT: 6,
        };
        const days = config.days.map((d) => dayMap[d]).join(',');
        const [hours, minutes] = config.time.split(':').map(Number);
        const cron = `0 ${minutes} ${hours} * * ${days}`;
        return {
          scheduleType: 'cron',
          scheduleConfig: {
            cron,
            timezone: config.timezone || 'Europe/Paris',
          },
        };
      }

      case 'sunrise':
      case 'sunset': {
        // Sun events need special handling - we schedule a one-time job
        // and reschedule after each execution
        const coords = getLocationCoords(config.location);
        const { delayMs, eventTime } = getDelayUntilSunEvent(
          triggerId,
          coords.lat,
          coords.lng,
          config.offsetMinutes || 0
        );

        return {
          scheduleType: 'once',
          scheduleConfig: {
            delayMs,
            eventTime: eventTime.toISOString(),
            event: triggerId,
            location: config.location,
            offsetMinutes: config.offsetMinutes || 0,
          },
        };
      }

      case 'cron': {
        return {
          scheduleType: 'cron',
          scheduleConfig: {
            cron: config.cron,
            timezone: config.timezone || 'Europe/Paris',
          },
        };
      }

      default:
        throw new Error(`Unknown time trigger: ${triggerId}`);
    }
  },

  /**
   * Schedule a rule with this service
   * @param {string} ruleId - Rule ID
   * @param {Object} trigger - Trigger definition
   * @param {Object} config - Trigger config
   */
  async scheduleRule(ruleId, trigger, config) {
    const { scheduleType, scheduleConfig } = this.getScheduleConfig(trigger, config);

    logger.info(
      {
        ruleId,
        triggerId: trigger.id,
        scheduleType,
        scheduleConfig,
      },
      'Scheduling rule'
    );

    const jobId = await scheduleRule({
      ruleId,
      scheduleType,
      scheduleConfig,
    });

    return { jobId, scheduleType, scheduleConfig };
  },

  /**
   * Remove a rule's schedule
   * @param {string} ruleId - Rule ID
   */
  async unscheduleRule(ruleId) {
    logger.info({ ruleId }, 'Removing rule schedule');
    await removeRuleSchedule(ruleId);
  },

  /**
   * Get trigger data when executed
   * @param {Object} trigger - Trigger definition
   * @param {Object} config - Trigger config
   * @returns {Object} Trigger data (ingredients)
   */
  getTriggerData(trigger, config) {
    const now = new Date();
    const data = {
      timestamp: now.toISOString(),
    };

    switch (trigger.id) {
      case 'interval':
        data.interval = config.minutes;
        break;

      case 'daily':
      case 'weekly':
        data.scheduledTime = config.time;
        if (trigger.id === 'weekly') {
          data.dayOfWeek = now.toLocaleString('en-US', { weekday: 'short' }).toUpperCase();
        }
        break;

      case 'sunrise':
      case 'sunset': {
        const coords = getLocationCoords(config.location);
        const times = getSunTimes(coords.lat, coords.lng, now);
        data.location = config.location;
        data[`${trigger.id}Time`] = times[trigger.id].toISOString();
        break;
      }

      case 'cron':
        break;
    }

    return data;
  },

  /**
   * Get all scheduled rules
   */
  async getScheduledRules() {
    return getScheduledRules();
  },

  /**
   * Get queue statistics
   */
  async getStats() {
    return getQueueStats();
  },

  /**
   * Get sun times for a location
   * @param {string} location - Location name or coords
   */
  getSunTimes(location) {
    const coords = getLocationCoords(location);
    const times = getSunTimes(coords.lat, coords.lng);
    return {
      location,
      coords,
      times: {
        sunrise: times.sunrise.toISOString(),
        sunset: times.sunset.toISOString(),
        solarNoon: times.solarNoon.toISOString(),
        dawn: times.dawn.toISOString(),
        dusk: times.dusk.toISOString(),
      },
    };
  },

  /**
   * Initialize the service
   */
  async initialize() {
    logger.info('Time Service initialized');
    return true;
  },

  /**
   * Health check
   */
  async healthCheck() {
    try {
      const stats = await this.getStats();
      return {
        healthy: true,
        stats,
      };
    } catch (error) {
      return {
        healthy: false,
        error: error.message,
      };
    }
  },
};

module.exports = timeService;
