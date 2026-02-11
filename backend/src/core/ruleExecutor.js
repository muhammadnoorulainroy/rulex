/**
 * Rule Executor
 * Executes rules: fetches trigger data, evaluates conditions, runs actions
 */

const { prisma } = require('../utils/db');
const logger = require('../utils/logger');
const serviceRegistry = require('./serviceRegistry');

/**
 * Execute a rule by ID
 * @param {string} ruleId - Rule UUID
 * @returns {Promise<Object>} Execution result
 */
async function executeRule(ruleId) {
  const startTime = Date.now();

  logger.info({ ruleId }, 'Starting rule execution');

  try {
    // 1. Fetch the rule with full details
    const rule = await prisma.rule.findUnique({
      where: { id: ruleId },
      include: {
        triggers: {
          include: {
            trigger: {
              include: { service: true },
            },
          },
          orderBy: { triggerOrder: 'asc' },
        },
        actions: {
          include: {
            action: {
              include: { service: true },
            },
          },
          orderBy: { executionOrder: 'asc' },
        },
      },
    });

    if (!rule) {
      throw new Error(`Rule not found: ${ruleId}`);
    }

    if (!rule.isActive) {
      logger.info({ ruleId }, 'Rule is inactive, skipping execution');
      return {
        success: false,
        ruleId,
        status: 'SKIPPED',
        reason: 'Rule is inactive',
      };
    }

    // 2. Gather trigger data (ingredients)
    const ingredients = await gatherIngredients(rule.triggers);

    logger.debug({ ruleId, ingredients }, 'Gathered trigger ingredients');

    // 3. Execute all actions in order
    const actionResults = [];
    for (const ruleAction of rule.actions) {
      try {
        const result = await executeAction(ruleAction, ingredients);
        actionResults.push({
          actionId: ruleAction.actionId,
          actionName: ruleAction.action.actionName,
          success: true,
          result,
        });
      } catch (error) {
        logger.error(
          {
            ruleId,
            actionId: ruleAction.actionId,
            error: error.message,
          },
          'Action execution failed'
        );
        actionResults.push({
          actionId: ruleAction.actionId,
          actionName: ruleAction.action.actionName,
          success: false,
          error: error.message,
        });
      }
    }

    // 4. Calculate execution time
    const executionTimeMs = Date.now() - startTime;
    const allSuccessful = actionResults.every((r) => r.success);

    // 5. Log execution to database
    await prisma.ruleExecution.create({
      data: {
        ruleId,
        status: allSuccessful ? 'SUCCESS' : 'FAILED',
        triggerData: ingredients,
        actionResults,
        executionTimeMs,
      },
    });

    logger.info(
      {
        ruleId,
        ruleName: rule.ruleName,
        success: allSuccessful,
        actionCount: actionResults.length,
        executionTimeMs,
      },
      'Rule execution completed'
    );

    return {
      success: allSuccessful,
      ruleId,
      ruleName: rule.ruleName,
      status: allSuccessful ? 'SUCCESS' : 'PARTIAL_FAILURE',
      actionResults,
      executionTimeMs,
    };
  } catch (error) {
    const executionTimeMs = Date.now() - startTime;

    // Log failed execution
    await prisma.ruleExecution.create({
      data: {
        ruleId,
        status: 'FAILED',
        errorMessage: error.message,
        executionTimeMs,
      },
    });

    logger.error({ ruleId, error: error.message }, 'Rule execution failed');

    return {
      success: false,
      ruleId,
      status: 'FAILED',
      error: error.message,
      executionTimeMs,
    };
  }
}

/**
 * Gather ingredients from all triggers
 * @param {Array} ruleTriggers - Rule trigger configurations
 * @returns {Promise<Object>} Combined ingredients
 */
async function gatherIngredients(ruleTriggers) {
  const ingredients = {
    timestamp: new Date().toISOString(),
  };

  for (const ruleTrigger of ruleTriggers) {
    const { trigger, triggerConfig } = ruleTrigger;
    const serviceDef = trigger.service.serviceName.toLowerCase();

    // Get service from registry
    const service = serviceRegistry.getService(serviceDef);

    if (service) {
      // Check if service has a getTriggerData method
      if (typeof service.getTriggerData === 'function') {
        const triggerDef = service.triggers?.find(
          (t) => t.id === trigger.triggerName.toLowerCase()
        );
        if (triggerDef) {
          const data = await service.getTriggerData(triggerDef, triggerConfig);
          Object.assign(ingredients, data);
        }
      }

      // Check if service has a fetch method (like weather service)
      if (typeof service.fetch === 'function' && triggerConfig.location) {
        try {
          const weatherData = await service.fetch(triggerConfig.location);
          Object.assign(ingredients, weatherData);
        } catch (error) {
          logger.warn(
            { service: serviceDef, error: error.message },
            'Failed to fetch service data'
          );
        }
      }
    }

    // Add trigger config as ingredients
    Object.assign(ingredients, triggerConfig);
  }

  return ingredients;
}

/**
 * Execute a single action
 * @param {Object} ruleAction - Rule action configuration
 * @param {Object} ingredients - Available data from triggers
 * @returns {Promise<Object>} Action result
 */
async function executeAction(ruleAction, ingredients) {
  const { action, actionConfig } = ruleAction;
  const serviceName = action.service.serviceName.toLowerCase();

  // Get service from registry
  const service = serviceRegistry.getService(serviceName);

  if (!service) {
    throw new Error(`Service not found: ${serviceName}`);
  }

  if (typeof service.executeAction !== 'function') {
    throw new Error(`Service ${serviceName} does not support action execution`);
  }

  // Find the action definition
  const actionDef = service.actions?.find(
    (a) => a.id === action.actionName.toLowerCase() || a.id === action.actionName
  );

  if (!actionDef) {
    throw new Error(`Action not found: ${action.actionName} in service ${serviceName}`);
  }

  logger.debug(
    {
      service: serviceName,
      action: actionDef.id,
      config: actionConfig,
    },
    'Executing action'
  );

  // Execute the action
  return service.executeAction(actionDef.id, actionConfig, ingredients);
}

/**
 * Test execute a rule (dry run)
 * @param {string} ruleId - Rule UUID
 * @returns {Promise<Object>} Test result with what would happen
 */
async function testRule(ruleId) {
  const rule = await prisma.rule.findUnique({
    where: { id: ruleId },
    include: {
      triggers: {
        include: {
          trigger: { include: { service: true } },
        },
      },
      actions: {
        include: {
          action: { include: { service: true } },
        },
      },
    },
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

module.exports = {
  executeRule,
  gatherIngredients,
  executeAction,
  testRule,
};
