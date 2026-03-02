/**
 * Storage Service - Characterization Tests
 *
 * Tests CSV writing behavior:
 * - File creation with headers
 * - Data row appending
 * - Column selection and ordering
 * - Header unit formatting
 */

const fs = require('fs');
const path = require('path');

jest.mock('fs');

jest.mock('../../src/utils/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn(),
}));

jest.mock('../../src/config/services.config', () => ({
  getServiceConfig: jest.fn(),
}));

const {
  writeToCSV,
  ensureDirectoryExists,
} = require('../../src/services/storage/csvWriter');
const storageService = require('../../src/services/storage');
const { getServiceConfig } = require('../../src/config/services.config');

describe('CSV Writer', () => {
  beforeEach(() => {
    getServiceConfig.mockReturnValue({
      dataDirectory: '/test-data',
      csvOutputPath: '/test-data',
    });
    fs.existsSync.mockReturnValue(false);
    fs.mkdirSync.mockReturnValue(undefined);
    fs.writeFileSync.mockReturnValue(undefined);
    fs.appendFileSync.mockReturnValue(undefined);
    fs.statSync.mockReturnValue({ size: 0 });
  });

  describe('writeToCSV', () => {
    it('should create file with headers when file does not exist', async () => {
      fs.existsSync.mockReturnValue(false);

      const result = await writeToCSV({
        filename: 'test.csv',
        data: { temperature: 25, humidity: 60 },
        columns: ['timestamp', 'temperature', 'humidity'],
      });

      expect(result.success).toBe(true);
      expect(fs.writeFileSync).toHaveBeenCalled();

      const headerCall = fs.writeFileSync.mock.calls[0];
      const headerLine = headerCall[1];
      expect(headerLine).toContain('timestamp');
      expect(headerLine).toContain('temperature');
      expect(headerLine).toContain('humidity');
    });

    it('should include units in CSV headers', async () => {
      fs.existsSync.mockReturnValue(false);

      await writeToCSV({
        filename: 'test.csv',
        data: { temperature: 25 },
        columns: ['timestamp', 'temperature', 'humidity'],
      });

      const headerCall = fs.writeFileSync.mock.calls[0];
      const headerLine = headerCall[1];
      expect(headerLine).toContain('temperature (\u00B0C)');
      expect(headerLine).toContain('humidity (%)');
      expect(headerLine).not.toContain('timestamp (');
    });

    it('should append data row after headers', async () => {
      fs.existsSync.mockReturnValue(false);

      await writeToCSV({
        filename: 'test.csv',
        data: { temperature: 25.5, humidity: 65 },
        columns: ['temperature', 'humidity'],
      });

      expect(fs.appendFileSync).toHaveBeenCalled();
      const rowCall = fs.appendFileSync.mock.calls[0];
      const rowLine = rowCall[1];
      expect(rowLine).toContain('25.5');
      expect(rowLine).toContain('65');
    });

    it('should append to existing file without rewriting headers', async () => {
      fs.existsSync.mockReturnValue(true);
      fs.statSync.mockReturnValue({ size: 100 });

      await writeToCSV({
        filename: 'existing.csv',
        data: { temperature: 22 },
        columns: ['temperature'],
      });

      expect(fs.writeFileSync).not.toHaveBeenCalled();
      expect(fs.appendFileSync).toHaveBeenCalled();
    });

    it('should auto-detect columns when none specified', async () => {
      fs.existsSync.mockReturnValue(false);

      const result = await writeToCSV({
        filename: 'auto.csv',
        data: { zone: 'Kitchen', temperature: 23 },
        columns: [],
      });

      expect(result.success).toBe(true);
      const headerCall = fs.writeFileSync.mock.calls[0];
      const headerLine = headerCall[1];
      expect(headerLine).toContain('timestamp');
      expect(headerLine).toContain('temperature');
      expect(headerLine).toContain('zone');
    });

    it('should handle write errors gracefully', async () => {
      fs.existsSync.mockReturnValue(false);
      fs.writeFileSync.mockImplementation(() => {
        throw new Error('Permission denied');
      });

      const result = await writeToCSV({
        filename: 'fail.csv',
        data: { temperature: 25 },
        columns: ['temperature'],
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain('Permission denied');
    });

    it('should escape commas in string values', async () => {
      fs.existsSync.mockReturnValue(false);

      await writeToCSV({
        filename: 'escape.csv',
        data: { location: 'Saint-Etienne, France' },
        columns: ['location'],
      });

      const rowCall = fs.appendFileSync.mock.calls[0];
      const rowLine = rowCall[1];
      expect(rowLine).toContain('"Saint-Etienne, France"');
    });

    it('should handle null values as empty strings', async () => {
      fs.existsSync.mockReturnValue(false);

      await writeToCSV({
        filename: 'null.csv',
        data: { temperature: null, zone: 'Room' },
        columns: ['temperature', 'zone'],
      });

      const rowCall = fs.appendFileSync.mock.calls[0];
      const rowLine = rowCall[1];
      expect(rowLine).toMatch(/^,Room/);
    });

    it('should use correct file path from config', async () => {
      fs.existsSync.mockReturnValue(false);

      await writeToCSV({
        filename: 'output.csv',
        data: { temperature: 25 },
        columns: ['temperature'],
      });

      const headerCall = fs.writeFileSync.mock.calls[0];
      const filePath = headerCall[0];
      expect(filePath).toBe(path.join('/test-data', 'output.csv'));
    });
  });

  describe('ensureDirectoryExists', () => {
    it('should create directory when it does not exist', () => {
      fs.existsSync.mockReturnValue(false);

      ensureDirectoryExists('/new-dir');

      expect(fs.mkdirSync).toHaveBeenCalledWith('/new-dir', { recursive: true });
    });

    it('should not create directory when it already exists', () => {
      fs.existsSync.mockReturnValue(true);

      ensureDirectoryExists('/existing-dir');

      expect(fs.mkdirSync).not.toHaveBeenCalled();
    });
  });
});

describe('Storage Service', () => {
  beforeEach(() => {
    getServiceConfig.mockReturnValue({
      dataDirectory: '/test-data',
      csvOutputPath: '/test-data',
    });
    fs.existsSync.mockReturnValue(false);
    fs.mkdirSync.mockReturnValue(undefined);
    fs.writeFileSync.mockReturnValue(undefined);
    fs.appendFileSync.mockReturnValue(undefined);
    fs.statSync.mockReturnValue({ size: 0 });
  });

  describe('Service Definition', () => {
    it('should have correct metadata', () => {
      expect(storageService.id).toBe('storage');
      expect(storageService.name).toBe('Storage Service');
      expect(storageService.serviceType).toBe('STORAGE');
    });

    it('should have no triggers', () => {
      expect(storageService.triggers).toHaveLength(0);
    });

    it('should have write_csv action', () => {
      expect(storageService.actions).toHaveLength(1);
      expect(storageService.actions[0].id).toBe('write_csv');
    });

    it('should require filename and columns in write_csv schema', () => {
      const schema = storageService.actions[0].configSchema;
      expect(schema.required).toContain('filename');
      expect(schema.required).toContain('columns');
    });
  });

  describe('executeAction', () => {
    it('should write CSV with specified columns', async () => {
      const result = await storageService.executeAction(
        'write_csv',
        { filename: 'test.csv', columns: ['timestamp', 'temperature'] },
        { temperature: 25, humidity: 60 }
      );

      expect(result.success).toBe(true);
    });

    it('should throw for unknown action', async () => {
      await expect(
        storageService.executeAction('read_csv', {}, {})
      ).rejects.toThrow('Unknown action');
    });
  });
});
