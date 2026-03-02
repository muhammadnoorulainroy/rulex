const asyncHandler = require('../../utils/asyncHandler');
const serviceRegistry = require('../../core/serviceRegistry');
const { getPrismaClient } = require('../../utils/db');
const { NotFoundError } = require('../../utils/errors');
const logger = require('../../utils/logger');

exports.getAll = asyncHandler(async (_req, res) => {
  const services = serviceRegistry.getAllServicesForAPI();

  res.json({
    success: true,
    data: services,
    count: services.length,
  });
});

exports.getById = asyncHandler(async (req, res) => {
  const service = serviceRegistry.getService(req.params.id);

  if (!service) {
    throw new NotFoundError('Service', req.params.id);
  }

  res.json({
    success: true,
    data: {
      id: service.id,
      name: service.name,
      description: service.description,
      serviceType: service.serviceType,
      protocol: service.protocol,
      triggers: service.triggers || [],
      actions: service.actions || [],
    },
  });
});

/**
 * Get all triggers from all services (enriched with database UUIDs)
 * GET /api/services/triggers
 */
exports.getAllTriggers = asyncHandler(async (_req, res) => {
  const prisma = getPrismaClient();
  const registryTriggers = serviceRegistry.getAllTriggers();

  // Fetch DB records keyed by triggerName (which stores registry id)
  const dbTriggers = await prisma.trigger.findMany({
    where: { isActive: true },
    select: { id: true, triggerName: true },
  });
  const dbMap = Object.fromEntries(dbTriggers.map((t) => [t.triggerName, t.id]));

  // Enrich each registry trigger with its database UUID
  const data = registryTriggers.map((t) => ({
    ...t,
    dbId: dbMap[t.id] || null,
  }));

  res.json({
    success: true,
    data,
    count: data.length,
  });
});

exports.getAllActions = asyncHandler(async (_req, res) => {
  const prisma = getPrismaClient();
  const registryActions = serviceRegistry.getAllActions();

  const dbActions = await prisma.action.findMany({
    where: { isActive: true },
    select: { id: true, actionName: true },
  });
  const dbMap = Object.fromEntries(dbActions.map((a) => [a.actionName, a.id]));

  // Enrich each registry action with its database UUID
  const data = registryActions.map((a) => ({
    ...a,
    dbId: dbMap[a.id] || null,
  }));

  res.json({
    success: true,
    data,
    count: data.length,
  });
});

/**
 * Get Slack workspace channels
 * GET /api/services/slack/channels
 */
exports.getSlackChannels = asyncHandler(async (_req, res) => {
  const notificationService = serviceRegistry.getService('notification');
  if (!notificationService) {
    return res.json({ success: false, error: 'Notification service not found', data: [] });
  }

  const result = await notificationService.getSlackChannels();

  if (!result.success) {
    logger.warn({ error: result.error }, 'Failed to fetch Slack channels');
    return res.json({ success: false, error: result.error, data: [] });
  }

  res.json({
    success: true,
    data: result.channels,
    count: result.channels.length,
  });
});

exports.getDiscordChannels = asyncHandler(async (_req, res) => {
  const notificationService = serviceRegistry.getService('notification');
  if (!notificationService) {
    return res.json({ success: false, error: 'Notification service not found', data: [] });
  }

  const result = await notificationService.getDiscordChannels();

  if (!result.success) {
    logger.warn({ error: result.error }, 'Failed to fetch Discord channels');
    return res.json({ success: false, error: result.error, data: [] });
  }

  res.json({
    success: true,
    data: result.channels,
    count: result.channels.length,
  });
});
