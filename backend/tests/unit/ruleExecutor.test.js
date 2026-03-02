/**
 * Rule Executor - Characterization Tests
 *
 * Tests rule execution pipeline:
 * - Fetching rules from DB
 * - Gathering trigger ingredients
 * - Executing actions sequentially
 * - Using event ingredients vs service data
 * - Error handling and logging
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
      findUnique: jest.fn(),
    },
    ruleExecution: {
      findMany: jest.fn(),
    },
  },
}));

jest.mock('../../src/core/serviceRegistry', () => ({
  getService: jest.fn(),
}));

jest.mock('../../src/repositories/ruleLog.repository', () => ({
  create: jest.fn().mockResolvedValue({}),
}));

const { executeRule, gatherIngredients, testRule } = require('../../src/core/ruleExecutor');
const { prisma } = require('../../src/utils/db');
const serviceRegistry = require('../../src/core/serviceRegistry');
const ruleLogRepository = require('../../src/repositories/ruleLog.repository');

function createDbRule(overrides = {}) {
  return {
    id: 'rule-1',
    ruleName: 'Test Rule',
    isActive: true,
    triggers: [
      {
        trigger: {
          triggerName: 'interval',
          service: { serviceName: 'Time Service' },
        },
        triggerConfig: { minutes: 15 },
      },
    ],
    actions: [
      {
        actionId: 'action-1',
        action: {
          actionName: 'send_telegram',
          service: { serviceName: 'Notification Service' },
        },
        actionConfig: { message: 'Hello {{temperature}}' },
      },
    ],
    ...overrides,
  };
}

describe('Rule Executor', () => {
  beforeEach(() => {
    ruleLogRepository.create.mockResolvedValue({});
  });

  describe('executeRule', () => {
    it('should execute rule and return success result', async () => {
      const mockService = {
        triggers: [{ id: 'interval' }],
        actions: [{ id: 'send_telegram' }],
        getTriggerData: jest.fn().mockReturnValue({ temperature: 25 }),
        executeAction: jest.fn().mockResolvedValue({ success: true }),
      };

      prisma.rule.findUnique.mockResolvedValue(createDbRule());
      serviceRegistry.getService.mockReturnValue(mockService);

      const result = await executeRule('rule-1');

      expect(result.success).toBe(true);
      expect(result.ruleId).toBe('rule-1');
      expect(result.status).toBe('SUCCESS');
      expect(result.executionTimeMs).toBeDefined();
    });

    it('should skip inactive rules', async () => {
      prisma.rule.findUnique.mockResolvedValue(createDbRule({ isActive: false }));

      const result = await executeRule('rule-1');

      expect(result.success).toBe(false);
      expect(result.status).toBe('SKIPPED');
    });

    it('should use event ingredients when provided', async () => {
      const mockService = {
        executeAction: jest.fn().mockResolvedValue({ success: true }),
        actions: [{ id: 'send_telegram' }],
      };

      const rule = createDbRule();
      prisma.rule.findUnique.mockResolvedValue(rule);
      serviceRegistry.getService.mockReturnValue(mockService);

      const eventData = { temperature: 30, zone: 'Kitchen' };
      await executeRule('rule-1', eventData);

      expect(mockService.executeAction).toHaveBeenCalledWith(
        'send_telegram',
        expect.any(Object),
        expect.objectContaining({ temperature: 30, zone: 'Kitchen' })
      );
    });

    it('should gather ingredients from service when no event data', async () => {
      const mockService = {
        triggers: [{ id: 'interval' }],
        getTriggerData: jest.fn().mockReturnValue({
          temperature: 22,
          interval: 15,
        }),
        executeAction: jest.fn().mockResolvedValue({ success: true }),
        actions: [{ id: 'send_telegram' }],
      };

      prisma.rule.findUnique.mockResolvedValue(createDbRule());
      serviceRegistry.getService.mockReturnValue(mockService);

      await executeRule('rule-1');

      expect(mockService.getTriggerData).toHaveBeenCalled();
      expect(mockService.executeAction).toHaveBeenCalledWith(
        'send_telegram',
        expect.any(Object),
        expect.objectContaining({ temperature: 22, interval: 15 })
      );
    });

    it('should execute multiple actions in order', async () => {
      const executionOrder = [];
      const mockService = {
        triggers: [{ id: 'interval' }],
        getTriggerData: jest.fn().mockReturnValue({}),
        executeAction: jest.fn().mockImplementation((actionId) => {
          executionOrder.push(actionId);
          return { success: true };
        }),
        actions: [{ id: 'send_telegram' }, { id: 'write_csv' }],
      };

      const rule = createDbRule({
        actions: [
          {
            actionId: 'action-1',
            action: {
              actionName: 'send_telegram',
              service: { serviceName: 'Notification Service' },
            },
            actionConfig: { message: 'test' },
          },
          {
            actionId: 'action-2',
            action: {
              actionName: 'write_csv',
              service: { serviceName: 'Notification Service' },
            },
            actionConfig: { filename: 'log.csv' },
          },
        ],
      });

      prisma.rule.findUnique.mockResolvedValue(rule);
      serviceRegistry.getService.mockReturnValue(mockService);

      const result = await executeRule('rule-1');

      expect(result.actionResults).toHaveLength(2);
      expect(executionOrder).toEqual(['send_telegram', 'write_csv']);
    });

    it('should handle action failure gracefully', async () => {
      const mockService = {
        triggers: [{ id: 'interval' }],
        getTriggerData: jest.fn().mockReturnValue({}),
        executeAction: jest.fn().mockRejectedValue(new Error('Network error')),
        actions: [{ id: 'send_telegram' }],
      };

      prisma.rule.findUnique.mockResolvedValue(createDbRule());
      serviceRegistry.getService.mockReturnValue(mockService);

      const result = await executeRule('rule-1');

      expect(result.success).toBe(false);
      expect(result.actionResults[0].success).toBe(false);
      expect(result.actionResults[0].error).toBe('Network error');
    });

    it('should return FAILED when rule is not found', async () => {
      prisma.rule.findUnique.mockResolvedValue(null);

      const result = await executeRule('nonexistent-rule');

      expect(result.success).toBe(false);
      expect(result.status).toBe('FAILED');
    });

    it('should log execution to database', async () => {
      const mockService = {
        triggers: [{ id: 'interval' }],
        getTriggerData: jest.fn().mockReturnValue({}),
        executeAction: jest.fn().mockResolvedValue({ success: true }),
        actions: [{ id: 'send_telegram' }],
      };

      prisma.rule.findUnique.mockResolvedValue(createDbRule());
      serviceRegistry.getService.mockReturnValue(mockService);

      await executeRule('rule-1');

      expect(ruleLogRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          ruleId: 'rule-1',
          status: 'SUCCESS',
        })
      );
    });

    it('should handle service not found', async () => {
      prisma.rule.findUnique.mockResolvedValue(createDbRule());
      serviceRegistry.getService.mockReturnValue(null);

      const result = await executeRule('rule-1');

      expect(result.success).toBe(false);
    });
  });

  describe('gatherIngredients', () => {
    it('should always include timestamp', async () => {
      serviceRegistry.getService.mockReturnValue(null);

      const ingredients = await gatherIngredients([]);

      expect(ingredients.timestamp).toBeDefined();
    });

    it('should get trigger data from service', async () => {
      const mockService = {
        triggers: [{ id: 'interval' }],
        getTriggerData: jest.fn().mockReturnValue({
          interval: 15,
          scheduledTime: '09:00',
        }),
      };
      serviceRegistry.getService.mockReturnValue(mockService);

      const ruleTriggers = [
        {
          trigger: {
            triggerName: 'interval',
            service: { serviceName: 'time service' },
          },
          triggerConfig: { minutes: 15 },
        },
      ];

      const ingredients = await gatherIngredients(ruleTriggers);

      expect(ingredients.interval).toBe(15);
      expect(ingredients.timestamp).toBeDefined();
    });

    it('should skip service when not found in registry', async () => {
      serviceRegistry.getService.mockReturnValue(null);

      const ruleTriggers = [
        {
          trigger: {
            triggerName: 'interval',
            service: { serviceName: 'unknown service' },
          },
          triggerConfig: { minutes: 15 },
        },
      ];

      const ingredients = await gatherIngredients(ruleTriggers);

      expect(ingredients.timestamp).toBeDefined();
      expect(ingredients.interval).toBeUndefined();
    });

    it('should include trigger config values that are not already in ingredients', async () => {
      const mockService = {
        triggers: [{ id: 'sensor_temperature' }],
        getTriggerData: jest.fn().mockReturnValue({ temperature: 28 }),
      };
      serviceRegistry.getService.mockReturnValue(mockService);

      const ruleTriggers = [
        {
          trigger: {
            triggerName: 'sensor_temperature',
            service: { serviceName: 'sensor service' },
          },
          triggerConfig: { zone: 'Kitchen', threshold: 30 },
        },
      ];

      const ingredients = await gatherIngredients(ruleTriggers);

      expect(ingredients.zone).toBe('Kitchen');
      expect(ingredients.threshold).toBe(30);
      expect(ingredients.temperature).toBe(28);
    });
  });

  describe('testRule', () => {
    it('should return rule info and ingredients without executing', async () => {
      const mockService = {
        triggers: [{ id: 'interval' }],
        getTriggerData: jest.fn().mockReturnValue({ interval: 15 }),
      };

      prisma.rule.findUnique.mockResolvedValue(createDbRule());
      serviceRegistry.getService.mockReturnValue(mockService);

      const result = await testRule('rule-1');

      expect(result.success).toBe(true);
      expect(result.rule.name).toBe('Test Rule');
      expect(result.ingredients).toBeDefined();
      expect(result.actions).toBeDefined();
    });

    it('should return failure for non-existent rule', async () => {
      prisma.rule.findUnique.mockResolvedValue(null);

      const result = await testRule('nonexistent');

      expect(result.success).toBe(false);
      expect(result.error).toBe('Rule not found');
    });
  });
});
