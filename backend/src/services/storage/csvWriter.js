/**
 * CSV Writer Utility
 * Handles writing data to CSV files with automatic header creation
 */

const fs = require('fs');
const path = require('path');
const logger = require('../../utils/logger');
const { getServiceConfig } = require('../../config/services.config');
const { getHeaderWithUnit } = require('../../utils/ingredientUnits');

/**
 * Ensure directory exists, create if not
 * @param {string} dirPath - Directory path
 */
function ensureDirectoryExists(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
    logger.info({ directory: dirPath }, 'Created data directory');
  }
}

/**
 * Check if file exists and has content
 * @param {string} filePath - File path
 * @returns {boolean}
 */
function fileHasContent(filePath) {
  try {
    if (!fs.existsSync(filePath)) {
      return false;
    }
    const stats = fs.statSync(filePath);
    return stats.size > 0;
  } catch {
    return false;
  }
}

/**
 * Write headers to CSV file
 * @param {string} filePath - File path
 * @param {string[]} headers - Column headers (variable names)
 */
function writeHeaders(filePath, headers) {
  // Add units to headers where applicable
  const headersWithUnits = headers.map((header) => getHeaderWithUnit(header));
  const headerLine = headersWithUnits.join(',') + '\n';
  fs.writeFileSync(filePath, headerLine, { encoding: 'utf8' });
  logger.debug(
    { filePath, originalHeaders: headers, formattedHeaders: headersWithUnits },
    'CSV headers written with units'
  );
}

/**
 * Append a row to CSV file
 * @param {string} filePath - File path
 * @param {Object} data - Data object
 * @param {string[]} columns - Column order
 */
function appendRow(filePath, data, columns) {
  const values = columns.map((col) => {
    const value = data[col];
    // Handle special cases
    if (value === null || value === undefined) {
      return '';
    }
    // Escape commas and quotes in string values
    if (typeof value === 'string') {
      if (value.includes(',') || value.includes('"') || value.includes('\n')) {
        return `"${value.replace(/"/g, '""')}"`;
      }
      return value;
    }
    return String(value);
  });

  const row = values.join(',') + '\n';
  fs.appendFileSync(filePath, row, { encoding: 'utf8' });
}

/**
 * Write data to CSV file
 * @param {Object} options - Write options
 * @param {string} options.filename - CSV filename
 * @param {Object} options.data - Data to write
 * @param {string[]} [options.columns] - Columns to write (order matters)
 * @returns {Promise<{ success: boolean, filePath: string, error?: string }>}
 */
async function writeToCSV({ filename, data, columns }) {
  const config = getServiceConfig('storage');
  const dataDir = config.dataDirectory || './data';
  const filePath = path.join(dataDir, filename);

  try {
    // Ensure data directory exists
    ensureDirectoryExists(dataDir);

    // Add timestamp if not present in data
    const writeData = {
      timestamp: new Date().toISOString(),
      ...data,
    };

    // Determine columns to write - auto-detect from data if not specified
    const writeColumns =
      columns && columns.length > 0
        ? columns
        : Object.keys(writeData).filter((k) => writeData[k] !== undefined && writeData[k] !== '');

    // Write headers if file doesn't exist or is empty
    if (!fileHasContent(filePath)) {
      writeHeaders(filePath, writeColumns);
      logger.info({ filePath, columns: writeColumns }, 'Created new CSV file with headers');
    }

    // Append the data row
    appendRow(filePath, writeData, writeColumns);

    logger.info(
      {
        filePath,
        data: writeData,
      },
      'Data written to CSV'
    );

    return {
      success: true,
      filePath,
      rowWritten: writeData,
    };
  } catch (error) {
    logger.error(
      {
        filePath,
        error: error.message,
      },
      'Failed to write to CSV'
    );

    return {
      success: false,
      filePath,
      error: error.message,
    };
  }
}

/**
 * Read CSV file contents
 * @param {string} filename - CSV filename
 * @returns {Promise<{ success: boolean, rows: Object[], error?: string }>}
 */
async function readCSV(filename) {
  const config = getServiceConfig('storage');
  const dataDir = config.dataDirectory || './data';
  const filePath = path.join(dataDir, filename);

  try {
    if (!fs.existsSync(filePath)) {
      return { success: true, rows: [], filePath };
    }

    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.trim().split('\n');

    if (lines.length === 0) {
      return { success: true, rows: [], filePath };
    }

    // Parse headers
    const headers = lines[0].split(',');

    // Parse data rows
    const rows = lines.slice(1).map((line) => {
      const values = line.split(',');
      const row = {};
      headers.forEach((header, index) => {
        row[header] = values[index] || '';
      });
      return row;
    });

    return { success: true, rows, filePath };
  } catch (error) {
    logger.error({ filePath, error: error.message }, 'Failed to read CSV');
    return { success: false, rows: [], error: error.message };
  }
}

module.exports = {
  writeToCSV,
  readCSV,
  ensureDirectoryExists,
};
