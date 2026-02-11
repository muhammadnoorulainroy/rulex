/**
 * Rule Execution Queue
 * Handles scheduled rule execution using BullMQ
 */

const { Queue } = require('bullmq');
const { getConnection } = require('./connection');
const logger = require('../utils/logger');

const QUEUE_NAME = 'rule-execution';

let queue = null;

/**
 * Get or create the rule execution queue
 * @returns {Queue} BullMQ Queue
 */
function getQueue() {
  if (!queue) {
    queue = new Queue(QUEUE_NAME, {
      connection: getConnection(),
      defaultJobOptions: {
        removeOnComplete: { count: 100 }, // Keep last 100 completed jobs
        removeOnFail: { count: 50 }, // Keep last 50 failed jobs
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
      },
    });

    logger.info({ queueName: QUEUE_NAME }, 'Rule queue initialized');
  }
  return queue;
}

/**
 * Schedule a rule for execution
 * @param {Object} params - Schedule parameters
 * @param {string} params.ruleId - Rule ID
 * @param {string} params.scheduleType - 'interval' | 'cron' | 'once'
 * @param {Object} params.scheduleConfig - Schedule configuration
 * @returns {Promise<string>} Job ID
 */
async function scheduleRule({ ruleId, scheduleType, scheduleConfig }) {
  const q = getQueue();
  const jobId = `rule-${ruleId}`;

  // Remove existing schedule for this rule
  await removeRuleSchedule(ruleId);

  const jobData = {
    ruleId,
    scheduleType,
    scheduledAt: new Date().toISOString(),
  };

  let job;

  switch (scheduleType) {
    case 'interval':
      // Every X milliseconds
      job = await q.add('execute', jobData, {
        repeat: {
          every: scheduleConfig.intervalMs,
        },
        jobId,
      });
      break;

    case 'cron':
      // Cron expression
      job = await q.add('execute', jobData, {
        repeat: {
          pattern: scheduleConfig.cron,
          tz: scheduleConfig.timezone || 'Europe/Paris',
        },
        jobId,
      });
      break;

    case 'once':
      // One-time delayed execution
      job = await q.add('execute', jobData, {
        delay: scheduleConfig.delayMs,
        jobId: `${jobId}-${Date.now()}`,
      });
      break;

    default:
      throw new Error(`Unknown schedule type: ${scheduleType}`);
  }

  logger.info(
    {
      ruleId,
      scheduleType,
      jobId: job.id,
    },
    'Rule scheduled'
  );

  return job.id;
}

/**
 * Remove a rule's schedule
 * @param {string} ruleId - Rule ID
 */
async function removeRuleSchedule(ruleId) {
  const q = getQueue();
  const jobId = `rule-${ruleId}`;

  try {
    // Remove repeatable jobs
    const repeatableJobs = await q.getRepeatableJobs();
    for (const job of repeatableJobs) {
      if (job.id === jobId || job.key.includes(jobId)) {
        await q.removeRepeatableByKey(job.key);
        logger.debug({ ruleId, jobKey: job.key }, 'Removed repeatable job');
      }
    }
  } catch (error) {
    logger.warn({ ruleId, error: error.message }, 'Error removing rule schedule');
  }
}

/**
 * Get all scheduled rules
 * @returns {Promise<Array>} List of scheduled jobs
 */
async function getScheduledRules() {
  const q = getQueue();
  const repeatableJobs = await q.getRepeatableJobs();
  return repeatableJobs.map((job) => ({
    id: job.id,
    key: job.key,
    pattern: job.pattern,
    every: job.every,
    next: job.next,
  }));
}

/**
 * Get queue stats
 * @returns {Promise<Object>} Queue statistics
 */
async function getQueueStats() {
  const q = getQueue();
  const [waiting, active, completed, failed, delayed] = await Promise.all([
    q.getWaitingCount(),
    q.getActiveCount(),
    q.getCompletedCount(),
    q.getFailedCount(),
    q.getDelayedCount(),
  ]);

  return { waiting, active, completed, failed, delayed };
}

/**
 * Close the queue
 */
async function closeQueue() {
  if (queue) {
    await queue.close();
    queue = null;
    logger.info('Rule queue closed');
  }
}

module.exports = {
  getQueue,
  scheduleRule,
  removeRuleSchedule,
  getScheduledRules,
  getQueueStats,
  closeQueue,
};
