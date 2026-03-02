/**
 * Sensor Event Evaluator - Characterization Tests
 *
 * Tests the behavioral contract of sensor rule evaluation:
 * - Presence detection triggers
 * - Temperature/humidity condition evaluation with operators
 * - Edge detection (rising edge only)
 * - Cooldown mechanism
 * - Zone filtering
 */

jest.mock('../../src/utils/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
}));

jest.mock('../../src/utils/db', () => ({
  prisma: {
    rule: {
      findMany: jest.fn(),
    },
  },
}));

jest.mock('../../src/core/serviceRegistry', () => ({
  getService: jest.fn(),
}));

jest.mock('../../src/core/ruleEngine', () => ({
  executeRule: jest.fn(),
}));

const {
  evaluateSensorRules,
  clearAllCooldowns,
  clearAllConditionStates,
  clearCooldown,
  clearConditionState,
  getConditionState,
  getCooldownStatus,
  DEFAULT_COOLDOWN_MS,
} = require('../../src/core/sensorEventEvaluator');

const { prisma } = require('../../src/utils/db');
const serviceRegistry = require('../../src/core/serviceRegistry');
const ruleEngine = require('../../src/core/ruleEngine');

function createSensorRule(triggerName, config, overrides = {}) {
  return {
    id: overrides.id || `rule-${triggerName}-${Date.now()}`,
    ruleName: overrides.ruleName || `Test ${triggerName} rule`,
    isActive: true,
    triggers: [
      {
        trigger: {
          triggerName,
          service: { serviceName: 'Sensor Service' },
        },
        triggerConfig: { ...config },
      },
    ],
    actions: [],
    ...overrides,
  };
}

describe('Sensor Event Evaluator', () => {
  beforeEach(() => {
    clearAllCooldowns();
    clearAllConditionStates();
    serviceRegistry.getService.mockReturnValue({ id: 'sensor', name: 'Sensor Service' });
    ruleEngine.executeRule.mockResolvedValue({ success: true });
  });

  describe('Presence Detection', () => {
    const presenceRule = () =>
      createSensorRule('presence_detected', { zone: 'Living Room' }, { id: 'presence-rule-1' });

    it('should fire when presence is detected', async () => {
      prisma.rule.findMany.mockResolvedValue([presenceRule()]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Living Room',
        present: true,
      });

      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);
      expect(ruleEngine.executeRule).toHaveBeenCalledWith(
        'presence-rule-1',
        expect.objectContaining({
          zone: 'Living Room',
          present: true,
          triggerName: 'presence_detected',
        })
      );
    });

    it('should not fire when presence is false', async () => {
      prisma.rule.findMany.mockResolvedValue([presenceRule()]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Living Room',
        present: false,
      });

      expect(ruleEngine.executeRule).not.toHaveBeenCalled();
    });

    it('should not fire when presence is undefined', async () => {
      prisma.rule.findMany.mockResolvedValue([presenceRule()]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Living Room',
        temperature: 25,
      });

      expect(ruleEngine.executeRule).not.toHaveBeenCalled();
    });
  });

  describe('Temperature Conditions', () => {
    it('should fire when temperature > threshold (gt operator)', async () => {
      const rule = createSensorRule(
        'sensor_temperature',
        { zone: 'Living Room', operator: 'gt', threshold: 25 },
        { id: 'temp-gt-rule' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Living Room',
        temperature: 30,
      });

      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);
      expect(ruleEngine.executeRule).toHaveBeenCalledWith(
        'temp-gt-rule',
        expect.objectContaining({
          temperature: 30,
          threshold: 25,
          operator: 'gt',
        })
      );
    });

    it('should not fire when temperature < threshold (gt operator)', async () => {
      const rule = createSensorRule(
        'sensor_temperature',
        { zone: 'Living Room', operator: 'gt', threshold: 25 },
        { id: 'temp-gt-nofire' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Living Room',
        temperature: 20,
      });

      expect(ruleEngine.executeRule).not.toHaveBeenCalled();
    });

    it('should fire when temperature < threshold (lt operator)', async () => {
      const rule = createSensorRule(
        'sensor_temperature',
        { zone: 'Bedroom', operator: 'lt', threshold: 18 },
        { id: 'temp-lt-rule' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Bedroom',
        temperature: 15,
      });

      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);
    });

    it('should fire when temperature equals threshold (gte operator)', async () => {
      const rule = createSensorRule(
        'sensor_temperature',
        { zone: 'Room', operator: 'gte', threshold: 25 },
        { id: 'temp-gte-rule' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        temperature: 25,
      });

      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);
    });

    it('should fire when temperature equals threshold within tolerance (eq operator)', async () => {
      const rule = createSensorRule(
        'sensor_temperature',
        { zone: 'Room', operator: 'eq', threshold: 22 },
        { id: 'temp-eq-rule' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        temperature: 22.005,
      });

      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);
    });

    it('should not fire when temperature is null', async () => {
      const rule = createSensorRule(
        'sensor_temperature',
        { zone: 'Room', operator: 'gt', threshold: 25 },
        { id: 'temp-null-rule' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        temperature: null,
      });

      expect(ruleEngine.executeRule).not.toHaveBeenCalled();
    });
  });

  describe('Humidity Conditions', () => {
    it('should fire when humidity exceeds threshold (gt operator)', async () => {
      const rule = createSensorRule(
        'sensor_humidity',
        { zone: 'Bathroom', operator: 'gt', threshold: 70 },
        { id: 'hum-gt-rule' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Bathroom',
        humidity: 80,
      });

      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);
    });

    it('should not fire when humidity is below threshold (gt operator)', async () => {
      const rule = createSensorRule(
        'sensor_humidity',
        { zone: 'Room', operator: 'gt', threshold: 70 },
        { id: 'hum-gt-nofire' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        humidity: 50,
      });

      expect(ruleEngine.executeRule).not.toHaveBeenCalled();
    });
  });

  describe('Zone Filtering', () => {
    it('should only fire for the matching zone', async () => {
      const rule = createSensorRule(
        'presence_detected',
        { zone: 'Kitchen' },
        { id: 'zone-filter-rule' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Living Room',
        present: true,
      });

      expect(ruleEngine.executeRule).not.toHaveBeenCalled();
    });

    it('should fire for any zone when no zone filter is set', async () => {
      const rule = createSensorRule('presence_detected', {}, { id: 'no-zone-rule' });
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Any Room',
        present: true,
      });

      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);
    });
  });

  describe('Cooldown Mechanism', () => {
    it('should not fire same rule again within cooldown period', async () => {
      const rule = createSensorRule(
        'presence_detected',
        { zone: 'Room' },
        { id: 'cooldown-rule' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        present: true,
      });
      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);

      ruleEngine.executeRule.mockClear();

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        present: true,
      });
      expect(ruleEngine.executeRule).not.toHaveBeenCalled();
    });

    it('should fire again after cooldown is cleared', async () => {
      const rule = createSensorRule(
        'presence_detected',
        { zone: 'Room' },
        { id: 'cooldown-clear-rule' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        present: true,
      });
      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);

      clearCooldown('cooldown-clear-rule');
      ruleEngine.executeRule.mockClear();

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        present: true,
      });
      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);
    });

    it('should report correct cooldown status', () => {
      const status = getCooldownStatus('nonexistent-rule');
      expect(status.inCooldown).toBe(false);
      expect(status.remainingMs).toBe(0);
    });

    it('should have correct default cooldown duration', () => {
      expect(DEFAULT_COOLDOWN_MS).toBe(60000);
    });
  });

  describe('Edge Detection (Condition Triggers)', () => {
    it('should fire on first evaluation when condition is true', async () => {
      const rule = createSensorRule(
        'sensor_temperature',
        { zone: 'Room', operator: 'gt', threshold: 20 },
        { id: 'edge-first-eval' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        temperature: 25,
      });

      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);
    });

    it('should not fire again when condition stays true (no edge)', async () => {
      const rule = createSensorRule(
        'sensor_temperature',
        { zone: 'Room', operator: 'gt', threshold: 20 },
        { id: 'edge-stay-true' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        temperature: 25,
      });
      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);

      clearCooldown('edge-stay-true');
      ruleEngine.executeRule.mockClear();

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        temperature: 26,
      });
      expect(ruleEngine.executeRule).not.toHaveBeenCalled();
    });

    it('should fire again after condition goes false then true (rising edge)', async () => {
      const rule = createSensorRule(
        'sensor_temperature',
        { zone: 'Room', operator: 'gt', threshold: 20 },
        { id: 'edge-rising' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      // First: condition true -> fires
      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        temperature: 25,
      });
      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);

      clearCooldown('edge-rising');
      ruleEngine.executeRule.mockClear();

      // Second: condition false -> no fire
      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        temperature: 15,
      });
      expect(ruleEngine.executeRule).not.toHaveBeenCalled();

      clearCooldown('edge-rising');
      ruleEngine.executeRule.mockClear();

      // Third: condition true again -> fires (rising edge)
      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        temperature: 25,
      });
      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(1);
    });

    it('should track condition state correctly', async () => {
      const rule = createSensorRule(
        'sensor_temperature',
        { zone: 'Room', operator: 'gt', threshold: 20 },
        { id: 'edge-state-track' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        temperature: 25,
      });
      expect(getConditionState('edge-state-track')).toBe(true);

      clearCooldown('edge-state-track');

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        temperature: 15,
      });
      expect(getConditionState('edge-state-track')).toBe(false);
    });

    it('should reset edge detection when condition state is cleared', async () => {
      const rule = createSensorRule(
        'sensor_temperature',
        { zone: 'Room', operator: 'gt', threshold: 20 },
        { id: 'edge-clear-state' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        temperature: 25,
      });
      clearConditionState('edge-clear-state');
      expect(getConditionState('edge-clear-state')).toBeUndefined();
    });
  });

  describe('Edge Cases', () => {
    it('should handle no sensor rules gracefully', async () => {
      prisma.rule.findMany.mockResolvedValue([]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        present: true,
      });

      expect(ruleEngine.executeRule).not.toHaveBeenCalled();
    });

    it('should handle missing sensor service gracefully', async () => {
      serviceRegistry.getService.mockReturnValue(null);
      prisma.rule.findMany.mockResolvedValue([]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        present: true,
      });

      expect(ruleEngine.executeRule).not.toHaveBeenCalled();
    });

    it('should skip unknown trigger types', async () => {
      const rule = createSensorRule(
        'unknown_trigger',
        { zone: 'Room' },
        { id: 'unknown-trigger-rule' }
      );
      prisma.rule.findMany.mockResolvedValue([rule]);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        present: true,
        temperature: 25,
      });

      expect(ruleEngine.executeRule).not.toHaveBeenCalled();
    });

    it('should evaluate multiple rules independently', async () => {
      const rules = [
        createSensorRule(
          'presence_detected',
          { zone: 'Room' },
          { id: 'multi-rule-1' }
        ),
        createSensorRule(
          'sensor_temperature',
          { zone: 'Room', operator: 'gt', threshold: 20 },
          { id: 'multi-rule-2' }
        ),
      ];
      prisma.rule.findMany.mockResolvedValue(rules);

      await evaluateSensorRules({
        device_id: 'esp32-1',
        zone: 'Room',
        present: true,
        temperature: 25,
      });

      expect(ruleEngine.executeRule).toHaveBeenCalledTimes(2);
    });
  });
});
