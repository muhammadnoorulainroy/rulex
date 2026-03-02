/**
 * Time Service - Characterization Tests
 *
 * Tests scheduling configuration and trigger data generation.
 * These behaviors must be preserved during refactoring.
 */

jest.mock('../../src/utils/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
}));

jest.mock('../../src/queues/ruleQueue', () => ({
  scheduleRule: jest.fn().mockResolvedValue('job-123'),
  removeRuleSchedule: jest.fn().mockResolvedValue(true),
  getScheduledRules: jest.fn().mockResolvedValue([]),
  getQueueStats: jest.fn().mockResolvedValue({ active: 0, waiting: 0 }),
}));

jest.mock('../../src/services/time/sunCalculator', () => ({
  getDelayUntilSunEvent: jest.fn(),
  getLocationCoords: jest.fn(),
  getSunTimes: jest.fn(),
  getAvailableLocations: jest.fn(),
}));

const timeService = require('../../src/services/time');
const sunCalc = require('../../src/services/time/sunCalculator');

describe('Time Service', () => {
  beforeEach(() => {
    sunCalc.getLocationCoords.mockReturnValue({ lat: 45.43, lng: 4.39 });
    sunCalc.getDelayUntilSunEvent.mockReturnValue({
      delayMs: 3600000,
      eventTime: new Date('2026-02-02T07:30:00Z'),
    });
    sunCalc.getSunTimes.mockReturnValue({
      sunrise: new Date('2026-02-02T07:30:00Z'),
      sunset: new Date('2026-02-02T17:30:00Z'),
      solarNoon: new Date('2026-02-02T12:30:00Z'),
      dawn: new Date('2026-02-02T07:00:00Z'),
      dusk: new Date('2026-02-02T18:00:00Z'),
    });
    sunCalc.getAvailableLocations.mockReturnValue(['Saint-Etienne', 'Paris']);
  });

  describe('getScheduleConfig', () => {
    it('should return interval config for interval trigger', () => {
      const result = timeService.getScheduleConfig({ id: 'interval' }, { minutes: 15 });

      expect(result.scheduleType).toBe('interval');
      expect(result.scheduleConfig.intervalMs).toBe(15 * 60 * 1000);
    });

    it('should return cron config for daily trigger', () => {
      const result = timeService.getScheduleConfig({ id: 'daily' }, { time: '09:30' });

      expect(result.scheduleType).toBe('cron');
      expect(result.scheduleConfig.cron).toBe('0 30 9 * * *');
    });

    it('should include timezone in daily config', () => {
      const result = timeService.getScheduleConfig(
        { id: 'daily' },
        { time: '14:00', timezone: 'America/New_York' }
      );

      expect(result.scheduleConfig.timezone).toBe('America/New_York');
    });

    it('should use default timezone when not specified', () => {
      const result = timeService.getScheduleConfig({ id: 'daily' }, { time: '09:00' });

      expect(result.scheduleConfig.timezone).toBeDefined();
    });

    it('should return cron config for weekly trigger with correct days', () => {
      const result = timeService.getScheduleConfig(
        { id: 'weekly' },
        { days: ['MON', 'WED', 'FRI'], time: '08:00' }
      );

      expect(result.scheduleType).toBe('cron');
      expect(result.scheduleConfig.cron).toBe('0 0 8 * * 1,3,5');
    });

    it('should return once config for sunrise trigger', () => {
      const result = timeService.getScheduleConfig(
        { id: 'sunrise' },
        { location: 'Saint-Etienne', offsetMinutes: 0 }
      );

      expect(result.scheduleType).toBe('once');
      expect(result.scheduleConfig.delayMs).toBe(3600000);
      expect(result.scheduleConfig.event).toBe('sunrise');
    });

    it('should return once config for sunset trigger', () => {
      const result = timeService.getScheduleConfig(
        { id: 'sunset' },
        { location: 'Saint-Etienne', offsetMinutes: 0 }
      );

      expect(result.scheduleType).toBe('once');
      expect(result.scheduleConfig.event).toBe('sunset');
    });

    it('should pass through cron expression for cron trigger', () => {
      const result = timeService.getScheduleConfig(
        { id: 'cron' },
        { cron: '0 */10 * * * *' }
      );

      expect(result.scheduleType).toBe('cron');
      expect(result.scheduleConfig.cron).toBe('0 */10 * * * *');
    });
  });

  describe('getScheduleConfig validation', () => {
    it('should throw for interval less than 1 minute', () => {
      expect(() => {
        timeService.getScheduleConfig({ id: 'interval' }, { minutes: 0 });
      }).toThrow();
    });

    it('should throw for interval greater than 1440 minutes', () => {
      expect(() => {
        timeService.getScheduleConfig({ id: 'interval' }, { minutes: 1441 });
      }).toThrow();
    });

    it('should throw for invalid daily time format', () => {
      expect(() => {
        timeService.getScheduleConfig({ id: 'daily' }, { time: '25:00' });
      }).toThrow();
    });

    it('should throw for weekly without days', () => {
      expect(() => {
        timeService.getScheduleConfig({ id: 'weekly' }, { time: '09:00' });
      }).toThrow();
    });

    it('should throw for weekly with empty days array', () => {
      expect(() => {
        timeService.getScheduleConfig({ id: 'weekly' }, { days: [], time: '09:00' });
      }).toThrow();
    });

    it('should throw for weekly with invalid day name', () => {
      expect(() => {
        timeService.getScheduleConfig({ id: 'weekly' }, { days: ['MONDAY'], time: '09:00' });
      }).toThrow();
    });

    it('should throw for sunrise without location', () => {
      expect(() => {
        timeService.getScheduleConfig({ id: 'sunrise' }, {});
      }).toThrow();
    });

    it('should throw for cron without expression', () => {
      expect(() => {
        timeService.getScheduleConfig({ id: 'cron' }, {});
      }).toThrow();
    });

    it('should throw for unknown trigger type', () => {
      expect(() => {
        timeService.getScheduleConfig({ id: 'unknown' }, {});
      }).toThrow();
    });
  });

  describe('getTriggerData', () => {
    it('should return interval data', () => {
      const data = timeService.getTriggerData({ id: 'interval' }, { minutes: 15 });

      expect(data.timestamp).toBeDefined();
      expect(data.interval).toBe(15);
      expect(data.intervalMs).toBe(15 * 60 * 1000);
    });

    it('should return daily data with scheduled time', () => {
      const data = timeService.getTriggerData({ id: 'daily' }, { time: '09:30' });

      expect(data.timestamp).toBeDefined();
      expect(data.scheduledTime).toBe('09:30');
    });

    it('should return weekly data with day of week', () => {
      const data = timeService.getTriggerData(
        { id: 'weekly' },
        { days: ['MON'], time: '09:00' }
      );

      expect(data.timestamp).toBeDefined();
      expect(data.scheduledTime).toBe('09:00');
      expect(data.dayOfWeek).toBeDefined();
    });

    it('should return sunrise data with sun time', () => {
      const data = timeService.getTriggerData(
        { id: 'sunrise' },
        { location: 'Saint-Etienne' }
      );

      expect(data.timestamp).toBeDefined();
      expect(data.location).toBe('Saint-Etienne');
      expect(data.sunriseTime).toBeDefined();
    });

    it('should return sunset data with sun time', () => {
      const data = timeService.getTriggerData(
        { id: 'sunset' },
        { location: 'Saint-Etienne' }
      );

      expect(data.timestamp).toBeDefined();
      expect(data.sunsetTime).toBeDefined();
    });

    it('should return cron data with expression', () => {
      const data = timeService.getTriggerData(
        { id: 'cron' },
        { cron: '0 0 * * *' }
      );

      expect(data.timestamp).toBeDefined();
      expect(data.cronExpression).toBe('0 0 * * *');
    });
  });

  describe('Service Definition', () => {
    it('should have correct service metadata', () => {
      expect(timeService.id).toBe('time');
      expect(timeService.name).toBe('Time Service');
      expect(timeService.serviceType).toBe('TIME');
      expect(timeService.protocol).toBe('INTERNAL');
    });

    it('should have 6 triggers', () => {
      expect(timeService.triggers).toHaveLength(6);
    });

    it('should have no actions', () => {
      expect(timeService.actions).toHaveLength(0);
    });

    it('should have all triggers with SCHEDULED type', () => {
      for (const trigger of timeService.triggers) {
        expect(trigger.triggerType).toBe('SCHEDULED');
      }
    });

    it('should have configSchema for all triggers', () => {
      for (const trigger of timeService.triggers) {
        expect(trigger.configSchema).toBeDefined();
        expect(trigger.configSchema.type).toBe('object');
        expect(trigger.configSchema.properties).toBeDefined();
      }
    });

    it('should have ingredients for all triggers', () => {
      for (const trigger of timeService.triggers) {
        expect(trigger.ingredients).toBeDefined();
        expect(trigger.ingredients.length).toBeGreaterThan(0);
        expect(trigger.ingredients).toContain('timestamp');
      }
    });

    it('should define trigger IDs as: interval, daily, weekly, sunrise, sunset, cron', () => {
      const ids = timeService.triggers.map((t) => t.id);
      expect(ids).toEqual(['interval', 'daily', 'weekly', 'sunrise', 'sunset', 'cron']);
    });
  });
});
