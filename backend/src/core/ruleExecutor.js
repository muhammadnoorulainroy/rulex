// Rule execution: fetches trigger data, runs actions sequentially, logs to DB

const { prisma } = require('../utils/db');
const logger = require('../utils/logger');
const serviceRegistry = require('./serviceRegistry');

const EXECUTION_TIMEOUT_MS = parseInt(process.env.RULE_EXECUTION_TIMEOUT_MS, 10) || 0;

const RULE_INCLUDE = {
  triggers: {
    include: {
      trigger: { include: { service: true } },
    },
    orderBy: { triggerOrder: 'asc' },
  },
  actions: {
    include: {
      action: { include: { service: true } },
    },
    orderBy: { executionOrder: 'asc' },
  },
};

async function executeRule(ruleId, eventIngredients = null) {
  const startTime = Date.now();

  logger.info({ ruleId, hasEventData: !!eventIngredients }, 'Starting rule execution');

  try {
    const rule = await fetchRule(ruleId);

    if (!rule.isActive) {
      logger.info({ ruleId, ruleName: rule.ruleName }, 'Rule is inactive, skipping');
      return buildResult(ruleId, {
        success: false,
        ruleName: rule.ruleName,
        status: 'SKIPPED',
        reason: 'Rule is inactive',
      });
    }

    // Use pre-collected event data when available (event-based triggers),
    // otherwise gather from services (scheduled triggers)
    const ingredients = eventIngredients
      ? { timestamp: new Date().toISOString(), ...eventIngredients }
      : await gatherIngredients(rule.triggers);

    // Always inject current sensor state so room* variables are available in any rule
    injectSensorState(ingredients, rule.triggers);

    logger.debug(
      { ruleId, ingredientKeys: Object.keys(ingredients) },
      'Gathered trigger ingredients'
    );

    const actionResults = await executeActions(rule, ingredients);

    const executionTimeMs = Date.now() - startTime;
    const successCount = actionResults.filter((r) => r.success).length;
    const failCount = actionResults.length - successCount;
    const allSuccessful = failCount === 0;

    await safeLogExecution(ruleId, {
      status: allSuccessful ? 'SUCCESS' : 'FAILED',
      triggerData: ingredients,
      actionResults,
      executionTimeMs,
    });

    logger.info(
      {
        ruleId,
        ruleName: rule.ruleName,
        success: allSuccessful,
        actions: { total: actionResults.length, succeeded: successCount, failed: failCount },
        executionTimeMs,
      },
      'Rule execution completed'
    );

    return buildResult(ruleId, {
      success: allSuccessful,
      ruleName: rule.ruleName,
      status: allSuccessful ? 'SUCCESS' : 'PARTIAL_FAILURE',
      actionResults,
      executionTimeMs,
    });
  } catch (error) {
    const executionTimeMs = Date.now() - startTime;

    await safeLogExecution(ruleId, {
      status: 'FAILED',
      errorMessage: error.message,
      executionTimeMs,
    });

    logger.error({ ruleId, error: error.message, executionTimeMs }, 'Rule execution failed');

    return buildResult(ruleId, {
      success: false,
      status: 'FAILED',
      error: error.message,
      executionTimeMs,
    });
  }
}

async function fetchRule(ruleId) {
  const rule = await prisma.rule.findUnique({
    where: { id: ruleId },
    include: RULE_INCLUDE,
  });

  if (!rule) {
    throw new Error(`Rule not found: ${ruleId}`);
  }

  return rule;
}

async function executeActions(rule, ingredients) {
  const results = [];

  for (const ruleAction of rule.actions) {
    const actionStart = Date.now();
    const actionMeta = {
      actionId: ruleAction.actionId,
      actionName: ruleAction.action.actionName,
      serviceName: ruleAction.action.service.serviceName,
    };

    try {
      let result;

      if (EXECUTION_TIMEOUT_MS > 0) {
        result = await withTimeout(
          executeAction(ruleAction, ingredients),
          EXECUTION_TIMEOUT_MS,
          `Action "${actionMeta.actionName}" timed out after ${EXECUTION_TIMEOUT_MS}ms`
        );
      } else {
        result = await executeAction(ruleAction, ingredients);
      }

      const actionSuccess = result?.success !== false;

      if (!actionSuccess) {
        logger.warn({ ...actionMeta, error: result?.error }, 'Action returned failure result');
      }

      results.push({
        ...actionMeta,
        success: actionSuccess,
        durationMs: Date.now() - actionStart,
        result,
      });
    } catch (error) {
      logger.error(
        {
          ruleId: rule.id,
          ...actionMeta,
          error: error.message,
        },
        'Action execution failed'
      );

      results.push({
        ...actionMeta,
        success: false,
        durationMs: Date.now() - actionStart,
        error: error.message,
      });
    }
  }

  return results;
}

async function gatherIngredients(ruleTriggers) {
  const ingredients = {
    timestamp: new Date().toISOString(),
  };

  for (const ruleTrigger of ruleTriggers) {
    const { trigger, triggerConfig } = ruleTrigger;
    const serviceName = trigger.service.serviceName.toLowerCase();

    const service = serviceRegistry.getService(serviceName);
    if (!service) {
      logger.warn({ serviceName }, 'Service not found in registry, skipping trigger');
      continue;
    }

    if (typeof service.getTriggerData === 'function') {
      const triggerDef = service.triggers?.find((t) => t.id === trigger.triggerName.toLowerCase());
      if (triggerDef) {
        try {
          const data = await service.getTriggerData(triggerDef, triggerConfig);
          Object.assign(ingredients, data);
        } catch (error) {
          logger.warn(
            { service: serviceName, trigger: triggerDef.id, error: error.message },
            'Failed to get trigger data'
          );
        }
      }
    }

    if (typeof service.fetch === 'function' && triggerConfig.location) {
      try {
        const fetchedData = await service.fetch(triggerConfig.location);
        Object.assign(ingredients, fetchedData);
      } catch (error) {
        logger.warn(
          { service: serviceName, error: error.message },
          'Failed to fetch external service data'
        );
      }
    }

    // Handle data enrichment for time-based triggers
    const enrichment = ruleTrigger.enrichment || triggerConfig.enrichment;
    if (enrichment) {
      try {
        const enrichedData = await fetchEnrichmentData(enrichment);
        Object.assign(ingredients, enrichedData);
        logger.info(
          { enrichmentKeys: Object.keys(enrichedData) },
          'Enriched trigger with additional data'
        );
      } catch (error) {
        logger.warn({ error: error.message }, 'Failed to fetch enrichment data');
      }
    }

    // Don't overwrite service data with raw config
    for (const [key, val] of Object.entries(triggerConfig)) {
      if (!(key in ingredients)) {
        ingredients[key] = val;
      }
    }
  }

  return ingredients;
}

/**
 * Always inject current sensor state into ingredients so that
 * roomTemperature, roomHumidity, roomPresence, etc. are available
 * in every rule template regardless of trigger type or enrichment config.
 */
function injectSensorState(ingredients, ruleTriggers) {
  try {
    const sensorService = serviceRegistry.getService('sensor');
    if (!sensorService) return;

    // Use getLatestReadings() which grabs data from any zone
    const latest = sensorService.getLatestReadings();

    if (!latest.hasData) return;

    if (latest.temperature != null && !('roomTemperature' in ingredients)) {
      ingredients.roomTemperature = latest.temperature;
    }

    if (latest.humidity != null && !('roomHumidity' in ingredients)) {
      ingredients.roomHumidity = latest.humidity;
    }

    if (latest.present != null && !('roomPresence' in ingredients)) {
      ingredients.roomPresence = latest.present;
    }

    if (latest.deviceId && !('roomDeviceId' in ingredients)) {
      ingredients.roomDeviceId = latest.deviceId;
    }

    if (!('roomZone' in ingredients)) {
      // Use configured zone name from trigger config for display
      let zone;
      for (const rt of ruleTriggers) {
        zone = rt.triggerConfig?.zone || rt.triggerConfig?.enrichment?.sensor?.zone;
        if (zone) break;
      }
      ingredients.roomZone = zone || 'default';
    }
  } catch (error) {
    logger.warn({ error: error.message }, 'Failed to inject sensor state');
  }
}

async function fetchEnrichmentData(enrichment) {
  const enrichedData = {};

  // Fetch sensor data from SensorService in-memory state.
  // Prefixed with "room" to avoid collision with weather data keys.
  if (enrichment.sensor?.enabled) {
    try {
      const sensorService = serviceRegistry.getService('sensor');
      if (sensorService) {
        const zone = enrichment.sensor.zone || 'default';
        const latest = sensorService.getLatestReadings();

        enrichedData.roomZone = zone;

        if (latest.temperature != null) {
          enrichedData.roomTemperature = latest.temperature;
        }
        if (latest.humidity != null) {
          enrichedData.roomHumidity = latest.humidity;
        }
        if (latest.present != null) {
          enrichedData.roomPresence = latest.present;
        }
        if (latest.deviceId) {
          enrichedData.roomDeviceId = latest.deviceId;
        }

        logger.debug(
          { zone, hasData: latest.hasData, roomTemp: latest.temperature, roomHumidity: latest.humidity },
          'Fetched sensor enrichment data from service state'
        );
      } else {
        logger.warn('Sensor service not found in registry for enrichment');
      }
    } catch (error) {
      logger.warn({ error: error.message }, 'Failed to fetch sensor enrichment');
    }
  }

  // Fetch weather data
  if (enrichment.weather?.enabled && enrichment.weather.location) {
    try {
      const weatherService = serviceRegistry.getService('weather service');
      if (weatherService && typeof weatherService.fetch === 'function') {
        const weatherData = await weatherService.fetch(enrichment.weather.location);
        Object.assign(enrichedData, weatherData);
        logger.debug(
          { location: enrichment.weather.location.name, temp: weatherData.temperature },
          'Fetched weather enrichment data'
        );
      }
    } catch (error) {
      logger.warn({ error: error.message }, 'Failed to fetch weather enrichment');
    }
  }

  return enrichedData;
}

async function executeAction(ruleAction, ingredients) {
  const { action, actionConfig } = ruleAction;
  const serviceName = action.service.serviceName.toLowerCase();

  const service = serviceRegistry.getService(serviceName);
  if (!service) {
    throw new Error(`Service not found: ${serviceName}`);
  }

  if (typeof service.executeAction !== 'function') {
    throw new Error(`Service "${serviceName}" does not support action execution`);
  }

  const actionDef = service.actions?.find(
    (a) => a.id === action.actionName.toLowerCase() || a.id === action.actionName
  );

  if (!actionDef) {
    throw new Error(`Action "${action.actionName}" not found in service "${serviceName}"`);
  }

  logger.debug({ service: serviceName, action: actionDef.id }, 'Executing action');

  return service.executeAction(actionDef.id, actionConfig, ingredients);
}

function buildResult(ruleId, data) {
  return { ruleId, ...data };
}

async function safeLogExecution(ruleId, data) {
  try {
    const ruleLogRepository = require('../repositories/ruleLog.repository');
    await ruleLogRepository.create({ ruleId, ...data });
  } catch (err) {
    logger.error({ ruleId, error: err.message }, 'Failed to log rule execution to database');
  }
}

function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function testRule(ruleId) {
  const rule = await prisma.rule.findUnique({
    where: { id: ruleId },
    include: RULE_INCLUDE,
  });

  if (!rule) {
    return { success: false, error: 'Rule not found' };
  }

  const ingredients = await gatherIngredients(rule.triggers);

  return {
    success: true,
    rule: {
      id: rule.id,
      name: rule.ruleName,
      isActive: rule.isActive,
      triggerCount: rule.triggers.length,
      actionCount: rule.actions.length,
    },
    ingredients,
    actions: rule.actions.map((a) => ({
      id: a.actionId,
      name: a.action.actionName,
      service: a.action.service.serviceName,
      config: a.actionConfig,
    })),
  };
}

async function getExecutionHistory(ruleId, limit = 10) {
  return prisma.ruleExecution.findMany({
    where: { ruleId },
    orderBy: { executedAt: 'desc' },
    take: limit,
    select: {
      id: true,
      status: true,
      executionTimeMs: true,
      executedAt: true,
      errorMessage: true,
    },
  });
}

module.exports = {
  executeRule,
  gatherIngredients,
  executeAction,
  testRule,
  getExecutionHistory,
};
