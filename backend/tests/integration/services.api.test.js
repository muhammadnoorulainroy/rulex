/**
 * Services API - Integration Tests
 *
 * Tests the HTTP contract for service discovery endpoints.
 * These endpoints expose the service registry to the frontend
 * and must maintain their response shape during refactoring.
 */

jest.mock('../../src/utils/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
  child: jest.fn(() => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
  })),
}));

jest.mock('../../src/utils/db', () => ({
  prisma: {
    trigger: { findMany: jest.fn() },
    action: { findMany: jest.fn() },
    rule: { findMany: jest.fn(), findUnique: jest.fn() },
    ruleExecution: { findMany: jest.fn() },
    service: { findMany: jest.fn() },
  },
  getPrismaClient: jest.fn(),
  connectDatabase: jest.fn(),
  disconnectDatabase: jest.fn(),
}));

jest.mock('../../src/core/serviceRegistry', () => ({
  getService: jest.fn(),
  getAllServices: jest.fn(),
  getAllServicesForAPI: jest.fn(),
  getAllTriggers: jest.fn(),
  getAllActions: jest.fn(),
  getTrigger: jest.fn(),
  getAction: jest.fn(),
  register: jest.fn(),
  autoDiscover: jest.fn(),
  initializeAll: jest.fn(),
  shutdownAll: jest.fn(),
}));

jest.mock('../../src/core/ruleEngine', () => ({
  loadRules: jest.fn(),
  executeRule: jest.fn(),
  on: jest.fn(),
  emit: jest.fn(),
}));

jest.mock('../../src/services/rules.service', () => ({
  listRules: jest.fn(),
  getRuleById: jest.fn(),
  createRule: jest.fn(),
  updateRule: jest.fn(),
  deleteRule: jest.fn(),
  toggleRule: jest.fn(),
  getStats: jest.fn(),
}));

jest.mock('../../src/core/ruleExecutor', () => ({
  executeRule: jest.fn(),
  testRule: jest.fn(),
}));

jest.mock('../../src/repositories/ruleLog.repository', () => ({
  create: jest.fn(),
  findRecent: jest.fn(),
  findByRuleId: jest.fn(),
  getStats: jest.fn(),
  findRecentFailures: jest.fn(),
}));

jest.mock('../../src/core/sensorEventEvaluator', () => ({
  evaluateSensorRules: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../src/mqtt/mqttClient', () => ({
  connect: jest.fn(),
  disconnect: jest.fn(),
  publish: jest.fn(),
  subscribe: jest.fn(),
  on: jest.fn(),
  isConnected: jest.fn().mockReturnValue(false),
}));

jest.mock('../../src/mqtt/emseClient', () => ({
  connect: jest.fn(),
  disconnect: jest.fn(),
  isConnected: jest.fn().mockReturnValue(false),
  getState: jest.fn().mockReturnValue({}),
  setHeatingSetpoint: jest.fn(),
  on: jest.fn(),
}));

jest.mock('../../src/queues/ruleQueue', () => ({
  scheduleRule: jest.fn(),
  removeRuleSchedule: jest.fn(),
  getScheduledRules: jest.fn().mockResolvedValue([]),
  getQueueStats: jest.fn().mockResolvedValue({}),
  pauseQueue: jest.fn(),
  resumeQueue: jest.fn(),
}));

jest.mock('../../src/queues/connection', () => ({
  getRedisConnection: jest.fn(),
  closeConnection: jest.fn(),
  isHealthy: jest.fn().mockResolvedValue(true),
}));

jest.mock('../../src/workers/ruleWorker', () => ({
  startWorker: jest.fn(),
  stopWorker: jest.fn(),
  getWorkerStatus: jest.fn().mockReturnValue({}),
}));

jest.mock('../../src/config/emse.config', () => ({
  emseConfig: { rooms: [] },
  SETPOINT_LEVELS: {},
  parseRoomId: jest.fn(),
  temperatureLogUrl: jest.fn(),
  setpointLogUrl: jest.fn(),
  decodeSetpoint: jest.fn(),
  addRoom: jest.fn(),
  removeRoom: jest.fn(),
}));

const request = require('supertest');
const app = require('../../src/app');
const serviceRegistry = require('../../src/core/serviceRegistry');
const { getPrismaClient } = require('../../src/utils/db');

const mockPrisma = {
  trigger: { findMany: jest.fn() },
  action: { findMany: jest.fn() },
};

describe('Services API', () => {
  beforeEach(() => {
    getPrismaClient.mockReturnValue(mockPrisma);
    mockPrisma.trigger.findMany.mockResolvedValue([]);
    mockPrisma.action.findMany.mockResolvedValue([]);
  });

  describe('GET /api/services', () => {
    it('should return all services', async () => {
      serviceRegistry.getAllServicesForAPI.mockReturnValue([
        {
          id: 'weather',
          name: 'Weather Service',
          serviceType: 'WEATHER',
          triggers: [{ id: 'temperature', name: 'Temperature' }],
          actions: [],
        },
        {
          id: 'notification',
          name: 'Notification Service',
          serviceType: 'NOTIFICATION',
          triggers: [],
          actions: [{ id: 'send_telegram', name: 'Send Telegram Message' }],
        },
      ]);

      const res = await request(app).get('/api/services').expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.count).toBe(2);
      expect(res.body.data[0].id).toBe('weather');
      expect(res.body.data[1].id).toBe('notification');
    });

    it('should return empty array when no services', async () => {
      serviceRegistry.getAllServicesForAPI.mockReturnValue([]);

      const res = await request(app).get('/api/services').expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(0);
    });
  });

  describe('GET /api/services/triggers', () => {
    it('should return all triggers enriched with DB IDs', async () => {
      serviceRegistry.getAllTriggers.mockReturnValue([
        {
          id: 'temperature',
          name: 'Temperature',
          serviceId: 'weather',
          configSchema: { type: 'object', properties: {} },
        },
        {
          id: 'presence_detected',
          name: 'Presence Detected',
          serviceId: 'sensor',
          configSchema: { type: 'object', properties: {} },
        },
      ]);

      mockPrisma.trigger.findMany.mockResolvedValue([
        { id: 'uuid-1', triggerName: 'temperature' },
        { id: 'uuid-2', triggerName: 'presence_detected' },
      ]);

      const res = await request(app).get('/api/services/triggers').expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.data[0].dbId).toBe('uuid-1');
      expect(res.body.data[1].dbId).toBe('uuid-2');
    });

    it('should return null dbId for triggers not yet synced', async () => {
      serviceRegistry.getAllTriggers.mockReturnValue([
        { id: 'new_trigger', name: 'New', serviceId: 'custom' },
      ]);
      mockPrisma.trigger.findMany.mockResolvedValue([]);

      const res = await request(app).get('/api/services/triggers').expect(200);

      expect(res.body.data[0].dbId).toBeNull();
    });
  });

  describe('GET /api/services/actions', () => {
    it('should return all actions enriched with DB IDs', async () => {
      serviceRegistry.getAllActions.mockReturnValue([
        {
          id: 'send_telegram',
          name: 'Send Telegram',
          serviceId: 'notification',
          configSchema: { type: 'object', properties: {} },
        },
        {
          id: 'write_csv',
          name: 'Write to CSV',
          serviceId: 'storage',
          configSchema: { type: 'object', properties: {} },
        },
      ]);

      mockPrisma.action.findMany.mockResolvedValue([
        { id: 'uuid-a1', actionName: 'send_telegram' },
        { id: 'uuid-a2', actionName: 'write_csv' },
      ]);

      const res = await request(app).get('/api/services/actions').expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.data[0].dbId).toBe('uuid-a1');
    });
  });

  describe('GET /api/services/:id', () => {
    it('should return single service details', async () => {
      serviceRegistry.getService.mockReturnValue({
        id: 'time',
        name: 'Time Service',
        description: 'Schedule rules',
        serviceType: 'TIME',
        protocol: 'INTERNAL',
        triggers: [{ id: 'interval', name: 'Every X Minutes' }],
        actions: [],
      });

      const res = await request(app).get('/api/services/time').expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe('time');
      expect(res.body.data.triggers).toHaveLength(1);
    });

    it('should return 404 for unknown service', async () => {
      serviceRegistry.getService.mockReturnValue(null);

      const res = await request(app).get('/api/services/unknown').expect(404);

      expect(res.body.success).toBeFalsy();
    });
  });

  describe('GET /health', () => {
    it('should return ok status', async () => {
      const res = await request(app).get('/health').expect(200);

      expect(res.body.status).toBe('ok');
      expect(res.body.timestamp).toBeDefined();
    });
  });
});
