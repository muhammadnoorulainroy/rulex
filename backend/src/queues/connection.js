/**
 * Redis Connection for Bull Queues
 */

const IORedis = require('ioredis');
const logger = require('../utils/logger');

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';

let connection = null;

/**
 * Get or create Redis connection
 * @returns {IORedis} Redis connection
 */
function getConnection() {
  if (!connection) {
    connection = new IORedis(REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });

    connection.on('connect', () => {
      logger.info({ url: REDIS_URL }, 'Redis connected');
    });

    connection.on('error', (err) => {
      logger.error({ error: err.message }, 'Redis connection error');
    });
  }
  return connection;
}

/**
 * Close Redis connection
 */
async function closeConnection() {
  if (connection) {
    await connection.quit();
    connection = null;
    logger.info('Redis connection closed');
  }
}

module.exports = {
  getConnection,
  closeConnection,
};
