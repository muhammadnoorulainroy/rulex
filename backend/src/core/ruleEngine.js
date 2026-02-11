/**
 * Rule Engine
 * Manages rule lifecycle: loads rules, schedules triggers, orchestrates execution
 */

const { prisma } = require('../utils/db');
const logger = require('../utils/logger');
const ruleExecutor = require('./ruleExecutor');
const serviceRegistry = require('./serviceRegistry');

class RuleEngine {
  constructor() {
    this.rules = new Map(); // ruleId -> rule
    this.initialized = false;
  }

  /**
   * Initialize the rule engine on server start
   * - Loads all enabled rules from database
   * - Registers time-based triggers with scheduler
   */
  async initialize() {
    if (this.initialized) {
      logger.warn('RuleEngine already initialized');
      return;
    }

    logger.info('Initializing Rule Engine...');

    try {
      // Load all enabled rules
      await this.loadRules();

      // Register time-based triggers
      await this.registerScheduledTriggers();

      this.initialized = true;
      logger.info({ ruleCount: this.rules.size }, 'Rule Engine initialized successfully');
    } catch (error) {
      logger.error({ error: error.message }, 'Failed to initialize Rule Engine');
      throw error;
    }
  }

  /**
   * Load all enabled rules from database
   * @returns {Promise<Array>} Loaded rules
   */
  async loadRules() {
    logger.info('Loading enabled rules from database...');

    const rules = await prisma.rule.findMany({
      where: { isActive: true },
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
      orderBy: { priority: 'desc' },
    });

    // Store in memory map
    this.rules.clear();
    for (const rule of rules) {
      this.rules.set(rule.id, rule);
    }

    logger.info({ count: rules.length }, 'Rules loaded from database');
    return rules;
  }

  /**
   * Reload rules (call when rules are created/updated/deleted)
   * - Refreshes rules from database
   * - Re-registers scheduled triggers
   */
  async reloadRules() {
    logger.info('Reloading rules...');

    // Unschedule all existing triggers
    await this.unscheduleAllTriggers();

    // Reload from database
    await this.loadRules();

    // Re-register scheduled triggers
    await this.registerScheduledTriggers();

    logger.info({ ruleCount: this.rules.size }, 'Rules reloaded successfully');
  }

  /**
   * Register time-based triggers with the scheduler
   */
  async registerScheduledTriggers() {
    const timeService = serviceRegistry.getService('time');
    if (!timeService) {
      logger.warn('Time Service not available, skipping scheduled trigger registration');
      return;
    }

    let scheduledCount = 0;

    for (const [ruleId, rule] of this.rules) {
      for (const ruleTrigger of rule.triggers) {
        const { trigger, triggerConfig } = ruleTrigger;

        // Check if this is a time-based trigger
        if (trigger.triggerType === 'SCHEDULED') {
          try {
            // Find the trigger definition in Time Service
            const triggerDef = timeService.triggers?.find(
              (t) => t.id === trigger.triggerName.toLowerCase()
            );

            if (triggerDef && typeof timeService.scheduleRule === 'function') {
              await timeService.scheduleRule(ruleId, triggerDef, triggerConfig);
              scheduledCount++;
              logger.debug(
                { ruleId, ruleName: rule.ruleName, triggerId: triggerDef.id },
                'Scheduled trigger registered'
              );
            }
          } catch (error) {
            logger.error(
              { ruleId, trigger: trigger.triggerName, error: error.message },
              'Failed to register scheduled trigger'
            );
          }
        }
      }
    }

    logger.info({ scheduledCount }, 'Scheduled triggers registered');
  }

  /**
   * Unschedule all triggers
   */
  async unscheduleAllTriggers() {
    const timeService = serviceRegistry.getService('time');
    if (!timeService || typeof timeService.unscheduleRule !== 'function') {
      return;
    }

    for (const ruleId of this.rules.keys()) {
      try {
        await timeService.unscheduleRule(ruleId);
      } catch (error) {
        logger.warn({ ruleId, error: error.message }, 'Failed to unschedule rule');
      }
    }

    logger.debug('All triggers unscheduled');
  }

  /**
   * Execute a rule by ID
   * @param {string} ruleId - Rule UUID
   * @param {Object} [triggerData] - Optional trigger data to pass
   * @returns {Promise<Object>} Execution result
   */
  async executeRule(ruleId, triggerData = {}) {
    return ruleExecutor.executeRule(ruleId, triggerData);
  }

  /**
   * Get a rule by ID (from memory cache)
   * @param {string} ruleId - Rule UUID
   * @returns {Object|undefined} Rule or undefined
   */
  getRule(ruleId) {
    return this.rules.get(ruleId);
  }

  /**
   * Get all loaded rules
   * @returns {Array} Array of rules
   */
  getAllRules() {
    return Array.from(this.rules.values());
  }

  /**
   * Add or update a rule in memory and schedule if needed
   * @param {string} ruleId - Rule UUID
   */
  async addOrUpdateRule(ruleId) {
    const rule = await prisma.rule.findUnique({
      where: { id: ruleId },
      include: {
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
      },
    });

    if (!rule) {
      // Rule was deleted, remove from memory
      await this.removeRule(ruleId);
      return;
    }

    // Unschedule existing triggers for this rule
    const timeService = serviceRegistry.getService('time');
    if (timeService && typeof timeService.unscheduleRule === 'function') {
      await timeService.unscheduleRule(ruleId);
    }

    if (rule.isActive) {
      // Add to memory
      this.rules.set(ruleId, rule);

      // Schedule triggers if active
      for (const ruleTrigger of rule.triggers) {
        const { trigger, triggerConfig } = ruleTrigger;
        if (trigger.triggerType === 'SCHEDULED' && timeService) {
          const triggerDef = timeService.triggers?.find(
            (t) => t.id === trigger.triggerName.toLowerCase()
          );
          if (triggerDef && typeof timeService.scheduleRule === 'function') {
            await timeService.scheduleRule(ruleId, triggerDef, triggerConfig);
          }
        }
      }

      logger.info({ ruleId, ruleName: rule.ruleName }, 'Rule added/updated in engine');
    } else {
      // Remove inactive rule from memory
      this.rules.delete(ruleId);
      logger.info({ ruleId }, 'Inactive rule removed from engine');
    }
  }

  /**
   * Remove a rule from memory and unschedule triggers
   * @param {string} ruleId - Rule UUID
   */
  async removeRule(ruleId) {
    const timeService = serviceRegistry.getService('time');
    if (timeService && typeof timeService.unscheduleRule === 'function') {
      await timeService.unscheduleRule(ruleId);
    }

    this.rules.delete(ruleId);
    logger.info({ ruleId }, 'Rule removed from engine');
  }

  /**
   * Shutdown the rule engine
   */
  async shutdown() {
    logger.info('Shutting down Rule Engine...');

    await this.unscheduleAllTriggers();
    this.rules.clear();
    this.initialized = false;

    logger.info('Rule Engine shutdown complete');
  }

  /**
   * Get engine status
   * @returns {Object} Status info
   */
  getStatus() {
    return {
      initialized: this.initialized,
      ruleCount: this.rules.size,
      rules: Array.from(this.rules.values()).map((r) => ({
        id: r.id,
        name: r.ruleName,
        isActive: r.isActive,
        triggerCount: r.triggers?.length || 0,
        actionCount: r.actions?.length || 0,
      })),
    };
  }
}

// Export singleton instance
module.exports = new RuleEngine();
