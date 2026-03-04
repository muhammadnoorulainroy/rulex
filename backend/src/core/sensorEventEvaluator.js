/**
 * Sensor Event Evaluator
 *
 * Evaluates sensor-based rules when sensor data is received from ESP32.
 * Handles both EVENT triggers (presence_detected) and CONDITION triggers
 * (temperature/humidity thresholds).
 */

const logger = require('../utils/logger');
const serviceRegistry = require('./serviceRegistry');
const ruleEngine = require('./ruleEngine');
const { prisma } = require('../utils/db');

// Cooldown tracking: ruleId -> last execution timestamp
const ruleCooldowns = new Map();

// Condition state tracking: ruleId -> { state: boolean, triggerName: string }
// Used for edge detection - only fire when condition transitions from false to true
// Also tracks trigger name so a rule's trigger type change resets the edge
const conditionStates = new Map();

// Default cooldown: 60 seconds (prevent spam)
const DEFAULT_COOLDOWN_MS = 60000;

/**
 * Check if a rule is in cooldown period
 * @param {string} ruleId - Rule ID
 * @param {number} cooldownMs - Cooldown period in milliseconds
 * @returns {boolean} True if rule is in cooldown
 */
function isInCooldown(ruleId, cooldownMs = DEFAULT_COOLDOWN_MS) {
  const lastExecution = ruleCooldowns.get(ruleId);
  if (!lastExecution) return false;

  const elapsed = Date.now() - lastExecution;
  return elapsed < cooldownMs;
}

/**
 * Mark rule as executed (for cooldown tracking)
 * @param {string} ruleId - Rule ID
 */
function markExecuted(ruleId) {
  ruleCooldowns.set(ruleId, Date.now());
}

/**
 * Check if condition state changed (edge detection)
 * Only returns true if condition transitioned from false to true.
 * Also resets when the trigger type changes (e.g. rule edited from no_presence to sensor_temperature).
 *
 * @param {string} ruleId - Rule ID
 * @param {boolean} currentState - Current condition state
 * @param {string} [triggerName] - Current trigger name (resets edge if trigger changed)
 * @returns {boolean} True if this is a rising edge (false -> true transition)
 */
function isRisingEdge(ruleId, currentState, triggerName) {
  const prev = conditionStates.get(ruleId);

  // Update state with trigger name
  conditionStates.set(ruleId, { state: currentState, triggerName });

  // First time seeing this rule, or trigger type changed - treat as fresh
  if (!prev || (triggerName && prev.triggerName !== triggerName)) {
    return currentState;
  }

  const lastState = prev.state;

  // Rising edge: was false, now true
  if (!lastState && currentState) {
    return true;
  }

  // All other cases: no firing
  // - Was true, still true (already handled)
  // - Was false, still false (condition not met)
  // - Was true, now false (falling edge - don't fire)
  return false;
}

/**
 * Evaluate operator conditions
 * @param {number} value - Actual sensor value
 * @param {string} operator - Comparison operator (gt, lt, gte, lte, eq)
 * @param {number} threshold - Threshold value
 * @returns {boolean} True if condition is met
 */
function evaluateCondition(value, operator, threshold) {
  if (value === null || value === undefined) return false;
  if (threshold === null || threshold === undefined) return false;

  switch (operator) {
    case 'gt':
      return value > threshold;
    case 'lt':
      return value < threshold;
    case 'gte':
      return value >= threshold;
    case 'lte':
      return value <= threshold;
    case 'eq':
      return Math.abs(value - threshold) < 0.01;
    default:
      logger.warn({ operator }, 'Unknown operator');
      return false;
  }
}

/**
 * Normalize zone name for comparison: lowercase, collapse whitespace/hyphens.
 * e.g. "Living Room" and "living-room" both become "livingroom"
 */
function normalizeZone(z) {
  return (z || '').toLowerCase().replace(/[\s\-_]+/g, '');
}

/**
 * Main sensor rule evaluator
 * Called when sensor data is received from ESP32
 *
 * @param {object} sensorData - Sensor data from ESP32
 * @param {string} sensorData.device_id - Device ID
 * @param {string} sensorData.zone - Zone/room name
 * @param {boolean} [sensorData.present] - Presence detection
 * @param {number} [sensorData.temperature] - Temperature in Celsius
 * @param {number} [sensorData.humidity] - Humidity percentage
 */
async function evaluateSensorRules(sensorData) {
  const { zone, present, temperature, humidity, device_id } = sensorData;
  const timestamp = new Date().toISOString();

  try {
    // Get sensor service
    const sensorService = serviceRegistry.getService('sensor');
    if (!sensorService) {
      logger.warn('Sensor service not found in registry');
      return;
    }

    // Find all active rules with sensor triggers
    const allRules = await prisma.rule.findMany({
      where: {
        isActive: true,
      },
      include: {
        triggers: {
          include: {
            trigger: {
              include: {
                service: true,
              },
            },
          },
        },
        actions: {
          include: {
            action: {
              include: {
                service: true,
              },
            },
          },
          orderBy: {
            executionOrder: 'asc',
          },
        },
      },
    });

    // Filter to rules with sensor triggers
    // Check both service name AND trigger name for sensor-related triggers
    const sensorTriggerNames = [
      'presence_detected',
      'no_presence',
      'sensor_temperature',
      'sensor_humidity',
    ];

    const sensorRules = allRules.filter((rule) =>
      rule.triggers.some(
        (t) =>
          t.trigger.service.serviceName.toLowerCase() === 'sensor service' ||
          sensorTriggerNames.includes(t.trigger.triggerName)
      )
    );

    if (sensorRules.length === 0) {
      logger.debug('No sensor rules configured');
      return;
    }

    logger.debug({ zone, rulesCount: sensorRules.length }, 'Evaluating sensor rules');

    let rulesTriggered = 0;

    // Evaluate each rule
    for (const rule of sensorRules) {
      try {
        const trigger = rule.triggers[0]; // One trigger per rule
        const triggerName = trigger.trigger.triggerName;
        const config = trigger.triggerConfig;

        // Zone filtering disabled — evaluate rules regardless of zone

        // Check cooldown
        if (isInCooldown(rule.id)) {
          logger.debug({ ruleId: rule.id, ruleName: rule.ruleName }, 'Rule in cooldown, skipping');
          continue;
        }

        let shouldFire = false;
        const eventData = {
          zone: config.zone || zone,
          device_id,
          timestamp,
          triggerName: trigger.trigger.triggerName,
        };

        if (present !== undefined) eventData.present = present;
        if (temperature !== undefined) eventData.temperature = temperature;
        if (humidity !== undefined) eventData.humidity = humidity;

        // Evaluate based on trigger type
        switch (triggerName) {
          case 'presence_detected': {
            const presenceActive = present === true;
            if (isRisingEdge(rule.id, presenceActive, triggerName)) {
              shouldFire = true;
              logger.info(
                { ruleId: rule.id, ruleName: rule.ruleName, zone },
                'Presence detected trigger fired (rising edge)'
              );
            } else if (presenceActive) {
              logger.debug(
                { ruleId: rule.id, ruleName: rule.ruleName, zone },
                'Presence still active (no edge)'
              );
            }
            break;
          }

          case 'sensor_temperature':
            // CONDITION trigger - use edge detection
            if (temperature !== undefined && temperature !== null) {
              const { operator, threshold } = config;
              const conditionMet = evaluateCondition(temperature, operator, threshold);

              // Only fire on rising edge (false -> true transition)
              if (isRisingEdge(rule.id, conditionMet, triggerName)) {
                shouldFire = true;
                eventData.threshold = threshold;
                eventData.operator = operator;
                logger.info(
                  {
                    ruleId: rule.id,
                    ruleName: rule.ruleName,
                    zone,
                    temperature,
                    operator,
                    threshold,
                    conditionMet,
                  },
                  'Temperature condition triggered (rising edge)'
                );
              } else if (conditionMet) {
                logger.debug(
                  { ruleId: rule.id, ruleName: rule.ruleName, zone, temperature },
                  'Temperature condition still true (no edge)'
                );
              }
            }
            break;

          case 'sensor_humidity':
            // CONDITION trigger - use edge detection
            if (humidity !== undefined && humidity !== null) {
              const { operator, threshold } = config;
              const conditionMet = evaluateCondition(humidity, operator, threshold);

              // Only fire on rising edge (false -> true transition)
              if (isRisingEdge(rule.id, conditionMet, triggerName)) {
                shouldFire = true;
                eventData.threshold = threshold;
                eventData.operator = operator;
                logger.info(
                  {
                    ruleId: rule.id,
                    ruleName: rule.ruleName,
                    zone,
                    humidity,
                    operator,
                    threshold,
                    conditionMet,
                  },
                  'Humidity condition triggered (rising edge)'
                );
              } else if (conditionMet) {
                logger.debug(
                  { ruleId: rule.id, ruleName: rule.ruleName, zone, humidity },
                  'Humidity condition still true (no edge)'
                );
              }
            }
            break;

          case 'no_presence': {
            const triggerConfig = {
              zone: zone || config.zone || 'default',
              duration_minutes: config.duration_minutes || 30,
            };
            const presenceResult = sensorService.checkTrigger(
              { id: 'no_presence' },
              triggerConfig
            );
            const conditionMet = presenceResult.fired;

            if (isRisingEdge(rule.id, conditionMet, triggerName)) {
              shouldFire = true;
              if (presenceResult.data) {
                eventData.duration = presenceResult.data.duration;
                eventData.lastPresenceAt = presenceResult.data.lastPresenceAt;
              }
              logger.info(
                {
                  ruleId: rule.id,
                  ruleName: rule.ruleName,
                  zone,
                  duration_minutes: triggerConfig.duration_minutes,
                  actualMinutes: presenceResult.data?.duration,
                },
                'No presence duration trigger fired (rising edge)'
              );
            } else if (conditionMet) {
              logger.debug(
                { ruleId: rule.id, ruleName: rule.ruleName, zone },
                'No presence condition still true (no edge)'
              );
            }
            break;
          }

          default:
            logger.debug({ triggerName }, 'Unknown sensor trigger type');
        }

        // Execute the rule if condition met
        if (shouldFire) {
          markExecuted(rule.id);
          rulesTriggered++;

          logger.info(
            { ruleId: rule.id, ruleName: rule.ruleName, eventData },
            'Executing rule from sensor event'
          );

          // Execute rule with event data (don't await - let it run async)
          ruleEngine.executeRule(rule.id, eventData).catch((error) => {
            logger.error(
              { ruleId: rule.id, error: error.message },
              'Failed to execute rule from sensor event'
            );
          });
        }
      } catch (error) {
        logger.error(
          { ruleId: rule.id, error: error.message },
          'Error evaluating individual sensor rule'
        );
      }
    }

    if (rulesTriggered > 0) {
      logger.info({ zone, rulesTriggered }, 'Sensor rules evaluation completed');
    }
  } catch (error) {
    logger.error({ zone, error: error.message }, 'Failed to evaluate sensor rules');
  }
}

/**
 * Clear cooldown for a specific rule
 * Useful for testing or manual override
 * @param {string} ruleId - Rule ID
 */
function clearCooldown(ruleId) {
  ruleCooldowns.delete(ruleId);
}

/**
 * Clear all cooldowns
 */
function clearAllCooldowns() {
  ruleCooldowns.clear();
}

/**
 * Clear condition state for a specific rule
 * Forces next evaluation to be treated as a rising edge
 * @param {string} ruleId - Rule ID
 */
function clearConditionState(ruleId) {
  conditionStates.delete(ruleId);
}

/**
 * Clear all condition states
 */
function clearAllConditionStates() {
  conditionStates.clear();
}

/**
 * Get condition state for a rule
 * @param {string} ruleId - Rule ID
 * @returns {{ state: boolean, triggerName: string }|undefined} Last condition state
 */
function getConditionState(ruleId) {
  return conditionStates.get(ruleId);
}

/**
 * Get cooldown status for a rule
 * @param {string} ruleId - Rule ID
 * @returns {object} Cooldown status
 */
function getCooldownStatus(ruleId) {
  const lastExecution = ruleCooldowns.get(ruleId);
  if (!lastExecution) {
    return { inCooldown: false, remainingMs: 0 };
  }

  const elapsed = Date.now() - lastExecution;
  const remaining = Math.max(0, DEFAULT_COOLDOWN_MS - elapsed);

  return {
    inCooldown: remaining > 0,
    remainingMs: remaining,
    lastExecutedAt: new Date(lastExecution).toISOString(),
  };
}

module.exports = {
  evaluateSensorRules,
  clearCooldown,
  clearAllCooldowns,
  getCooldownStatus,
  clearConditionState,
  clearAllConditionStates,
  getConditionState,
  DEFAULT_COOLDOWN_MS,
};
