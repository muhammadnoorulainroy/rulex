const BaseService = require('../../src/core/BaseService');

class TestService extends BaseService {
  constructor(overrides = {}) {
    super({
      id: 'test',
      name: 'Test Service',
      description: 'A test service',
      serviceType: 'STORAGE',
      protocol: 'INTERNAL',
      ...overrides,
    });
  }
}

describe('BaseService', () => {
  describe('Abstract enforcement', () => {
    it('should throw when instantiated directly', () => {
      expect(() => new BaseService({ id: 'x', name: 'X', description: 'X', serviceType: 'X' }))
        .toThrow('BaseService is abstract');
    });
  });

  describe('Constructor validation', () => {
    it('should throw when id is missing', () => {
      expect(() => new TestService({ id: '' })).toThrow('Service must provide an id');
    });

    it('should throw when name is missing', () => {
      expect(() => new TestService({ name: '' })).toThrow('Service must provide a name');
    });

    it('should throw when description is missing', () => {
      expect(() => new TestService({ description: '' })).toThrow('Service must provide a description');
    });

    it('should throw when serviceType is missing', () => {
      expect(() => new TestService({ serviceType: '' })).toThrow('Service must provide a serviceType');
    });

    it('should set all identity fields from constructor config', () => {
      const svc = new TestService();
      expect(svc.id).toBe('test');
      expect(svc.name).toBe('Test Service');
      expect(svc.description).toBe('A test service');
      expect(svc.serviceType).toBe('STORAGE');
      expect(svc.protocol).toBe('INTERNAL');
    });

    it('should default protocol to INTERNAL', () => {
      const svc = new TestService();
      expect(svc.protocol).toBe('INTERNAL');
    });

    it('should accept custom protocol', () => {
      const svc = new TestService({ protocol: 'HTTP' });
      expect(svc.protocol).toBe('HTTP');
    });

    it('should set optional connectionConfig', () => {
      const svc = new TestService({ connectionConfig: { mqtt: { url: 'mqtt://localhost' } } });
      expect(svc.connectionConfig).toEqual({ mqtt: { url: 'mqtt://localhost' } });
    });

    it('should set optional version', () => {
      const svc = new TestService({ version: '2.0.0' });
      expect(svc.version).toBe('2.0.0');
    });
  });

  describe('Default triggers and actions', () => {
    it('should return empty triggers by default', () => {
      const svc = new TestService();
      expect(svc.triggers).toEqual([]);
    });

    it('should return empty actions by default', () => {
      const svc = new TestService();
      expect(svc.actions).toEqual([]);
    });

    it('should allow setting triggers via property assignment', () => {
      const svc = new TestService();
      svc.triggers = [{ id: 'test_trigger' }];
      expect(svc.triggers).toEqual([{ id: 'test_trigger' }]);
    });

    it('should allow setting actions via property assignment', () => {
      const svc = new TestService();
      svc.actions = [{ id: 'test_action' }];
      expect(svc.actions).toEqual([{ id: 'test_action' }]);
    });
  });

  describe('Default method implementations', () => {
    let svc;
    beforeEach(() => { svc = new TestService(); });

    it('initialize should resolve without error', async () => {
      await expect(svc.initialize()).resolves.toBeUndefined();
    });

    it('shutdown should resolve without error', async () => {
      await expect(svc.shutdown()).resolves.toBeUndefined();
    });

    it('executeAction should throw by default', async () => {
      await expect(svc.executeAction('some_action', {}, {}))
        .rejects.toThrow('Service "test" does not implement executeAction');
    });

    it('getTriggerData should return object with timestamp', () => {
      const data = svc.getTriggerData({}, {});
      expect(data).toHaveProperty('timestamp');
      expect(typeof data.timestamp).toBe('string');
    });

    it('getScheduleConfig should return null', () => {
      expect(svc.getScheduleConfig({}, {})).toBeNull();
    });

    it('checkTrigger should return { fired: false }', () => {
      expect(svc.checkTrigger({}, {})).toEqual({ fired: false });
    });
  });

  describe('Subclass overrides', () => {
    class CustomService extends BaseService {
      constructor() {
        super({ id: 'custom', name: 'Custom', description: 'Custom svc', serviceType: 'CUSTOM' });
        this.triggers = [{ id: 'my_trigger', name: 'My Trigger', description: 'T', configSchema: { type: 'object', properties: {} } }];
        this.actions = [{ id: 'my_action', name: 'My Action', description: 'A', configSchema: { type: 'object', properties: {} } }];
      }

      async executeAction(actionId, config, ingredients) {
        return { success: true, actionId, config, ingredients };
      }

      getTriggerData() {
        return { custom: true };
      }
    }

    it('should use subclass triggers', () => {
      const svc = new CustomService();
      expect(svc.triggers).toHaveLength(1);
      expect(svc.triggers[0].id).toBe('my_trigger');
    });

    it('should use subclass actions', () => {
      const svc = new CustomService();
      expect(svc.actions).toHaveLength(1);
      expect(svc.actions[0].id).toBe('my_action');
    });

    it('should use subclass executeAction', async () => {
      const svc = new CustomService();
      const result = await svc.executeAction('my_action', { key: 1 }, { temp: 20 });
      expect(result.success).toBe(true);
      expect(result.actionId).toBe('my_action');
    });

    it('should use subclass getTriggerData', () => {
      const svc = new CustomService();
      expect(svc.getTriggerData({}, {})).toEqual({ custom: true });
    });
  });

  describe('Dynamic getter override (e.g. HeatingService pattern)', () => {
    class DynamicService extends BaseService {
      constructor() {
        super({ id: 'dynamic', name: 'Dynamic', description: 'Dynamic svc', serviceType: 'DYNAMIC' });
        this.triggers = [];
      }

      get actions() {
        return [{ id: 'dynamic_action', name: `Action-${Date.now()}` }];
      }
    }

    it('should call the dynamic getter each time', () => {
      const svc = new DynamicService();
      const a1 = svc.actions;
      const a2 = svc.actions;
      expect(a1).toHaveLength(1);
      expect(a2).toHaveLength(1);
      expect(a1[0].id).toBe('dynamic_action');
      expect(a1).not.toBe(a2); // new array each call
    });

    it('should still have static triggers from constructor', () => {
      const svc = new DynamicService();
      expect(svc.triggers).toEqual([]);
    });
  });

  describe('Service registry compatibility', () => {
    it('should pass validateService checks', () => {
      const { validateService } = require('../../src/core/interfaces/service.interface');
      const svc = new TestService();
      svc.triggers = [];
      svc.actions = [{ id: 'test_action', name: 'Test', description: 'Test action', configSchema: { type: 'object', properties: {} } }];

      const result = validateService(svc);
      expect(result.valid).toBe(true);
      expect(result.errors).toHaveLength(0);
    });

    it('should be instanceof BaseService', () => {
      const svc = new TestService();
      expect(svc).toBeInstanceOf(BaseService);
    });
  });
});
