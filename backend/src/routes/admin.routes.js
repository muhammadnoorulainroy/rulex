/**
 * Admin Routes
 * Bull Board dashboard and admin endpoints
 */

const express = require('express');
const router = express.Router();
const { createBullBoard } = require('@bull-board/api');
const { BullMQAdapter } = require('@bull-board/api/bullMQAdapter');
const { ExpressAdapter } = require('@bull-board/express');
const { getQueue } = require('../queues/ruleQueue');
const { getWorkerStatus } = require('../workers/ruleWorker');
const logger = require('../utils/logger');

let serverAdapter = null;

/**
 * Initialize Bull Board
 * @returns {ExpressAdapter} Express adapter for Bull Board
 */
function initBullBoard() {
  if (serverAdapter) {
    return serverAdapter;
  }

  serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath('/admin/queues');

  const queue = getQueue();

  createBullBoard({
    queues: [new BullMQAdapter(queue)],
    serverAdapter,
  });

  logger.info('Bull Board initialized at /admin/queues');

  return serverAdapter;
}

/**
 * GET /admin/status
 * Get system status
 */
router.get('/status', async (req, res) => {
  try {
    const workerStatus = getWorkerStatus();
    const timeService = require('../services/time');
    const ruleEngine = require('../core/ruleEngine');
    const queueStats = await timeService.getStats();
    const engineStatus = ruleEngine.getStatus();

    res.json({
      status: 'healthy',
      worker: workerStatus,
      queue: queueStats,
      ruleEngine: engineStatus,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    logger.error({ error: error.message }, 'Admin status check failed');
    res.status(500).json({
      status: 'error',
      error: error.message,
    });
  }
});

/**
 * Setup Bull Board routes
 * @param {express.Application} app - Express app
 */
function setupBullBoard(app) {
  const adapter = initBullBoard();
  app.use('/admin/queues', adapter.getRouter());
  logger.info('Bull Board routes mounted at /admin/queues');
}

module.exports = {
  router,
  setupBullBoard,
};
