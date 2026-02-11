/**
 * Rule Execution Worker
 * Processes scheduled rule execution jobs
 */

const { Worker } = require('bullmq');
const { getConnection } = require('../queues/connection');
const logger = require('../utils/logger');

const QUEUE_NAME = 'rule-execution';

let worker = null;

/**
 * Process a rule execution job
 * @param {Object} job - BullMQ Job
 */
async function processJob(job) {
  const { ruleId, scheduleType } = job.data;
  const startTime = Date.now();

  logger.info(
    {
      jobId: job.id,
      ruleId,
      scheduleType,
    },
    'Processing scheduled rule'
  );

  try {
    // Import here to avoid circular dependencies
    const ruleExecutor = require('../core/ruleExecutor');

    // Execute the rule
    const result = await ruleExecutor.executeRule(ruleId);

    const duration = Date.now() - startTime;

    logger.info(
      {
        jobId: job.id,
        ruleId,
        success: result.success,
        duration,
      },
      'Rule execution completed'
    );

    return result;
  } catch (error) {
    logger.error(
      {
        jobId: job.id,
        ruleId,
        error: error.message,
      },
      'Rule execution failed'
    );
    throw error;
  }
}

/**
 * Start the worker
 */
function startWorker() {
  if (worker) {
    logger.warn('Worker already running');
    return worker;
  }

  worker = new Worker(QUEUE_NAME, processJob, {
    connection: getConnection(),
    concurrency: 5, // Process up to 5 jobs concurrently
  });

  worker.on('completed', (job, result) => {
    logger.debug(
      {
        jobId: job.id,
        ruleId: job.data.ruleId,
        result: result?.success,
      },
      'Job completed'
    );
  });

  worker.on('failed', (job, err) => {
    logger.error(
      {
        jobId: job?.id,
        ruleId: job?.data?.ruleId,
        error: err.message,
        attempts: job?.attemptsMade,
      },
      'Job failed'
    );
  });

  worker.on('error', (err) => {
    logger.error({ error: err.message }, 'Worker error');
  });

  logger.info({ queueName: QUEUE_NAME, concurrency: 5 }, 'Rule worker started');

  return worker;
}

/**
 * Stop the worker
 */
async function stopWorker() {
  if (worker) {
    await worker.close();
    worker = null;
    logger.info('Rule worker stopped');
  }
}

/**
 * Get worker status
 * @returns {Object} Worker status
 */
function getWorkerStatus() {
  return {
    running: !!worker,
    queueName: QUEUE_NAME,
  };
}

module.exports = {
  startWorker,
  stopWorker,
  getWorkerStatus,
};
