/**
 * Storage Service
 * Handles data storage to CSV files
 */

const BaseService = require('../../core/BaseService');
const logger = require('../../utils/logger');
const { writeToCSV, readCSV, ensureDirectoryExists } = require('./csvWriter');
const { getServiceConfig } = require('../../config/services.config');

class StorageService extends BaseService {
  constructor() {
    super({
      id: 'storage',
      name: 'Storage Service',
      description: 'Writes data to CSV files',
      serviceType: 'STORAGE',
      protocol: 'INTERNAL',
    });

    this.triggers = [];
    this.actions = [
      {
        id: 'write_csv',
        name: 'Write to CSV',
        description: 'Appends trigger data to a CSV file with timestamp',
        actionType: 'WRITE',
        configSchema: {
          type: 'object',
          properties: {
            filename: {
              type: 'string',
              description: 'Name of the CSV file',
              default: 'data.csv',
            },
            columns: {
              type: 'array',
              description: 'Select which data fields to include as CSV columns',
              items: { type: 'string' },
              placeholder: 'timestamp, temperature, etc.',
              format: 'column-select',
            },
          },
          required: ['filename', 'columns'],
        },
      },
    ];
  }

  async executeAction(actionId, config, ingredients) {
    logger.debug({ actionId, config, ingredients }, 'Executing storage action');

    switch (actionId) {
      case 'write_csv':
        return await this.writeToCsv(config, ingredients);
      default:
        throw new Error(`Unknown action: ${actionId}`);
    }
  }

  async writeToCsv(config, ingredients) {
    const { filename = 'data.csv', columns } = config;

    const data = {
      timestamp: new Date().toISOString(),
      ...ingredients,
    };

    const writeColumns =
      columns && columns.length > 0
        ? columns
        : ['timestamp', ...Object.keys(ingredients).filter((k) => k !== 'timestamp')];

    const result = await writeToCSV({
      filename,
      data,
      columns: writeColumns,
    });

    if (result.success) {
      logger.info({ filename, columns: writeColumns }, 'CSV write action completed');
    } else {
      logger.error({ filename, error: result.error }, 'CSV write action failed');
    }

    return result;
  }

  async readFromCsv(filename) {
    return await readCSV(filename);
  }

  async initialize() {
    const config = getServiceConfig('storage');
    ensureDirectoryExists(config.dataDirectory || './data');

    logger.info(
      {
        dataDirectory: config.dataDirectory,
        csvOutputPath: config.csvOutputPath,
      },
      'Storage service initialized'
    );
  }

  async shutdown() {
    logger.info('Storage service shutdown');
  }
}

module.exports = new StorageService();
