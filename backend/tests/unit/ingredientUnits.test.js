/**
 * Ingredient Units - Characterization Tests
 *
 * Tests the unit mapping and formatting utilities
 * used across CSV headers and ingredient display.
 */

const {
  INGREDIENT_UNITS,
  getHeaderWithUnit,
  formatColumnName,
  getFormattedHeader,
} = require('../../src/utils/ingredientUnits');

describe('Ingredient Units', () => {
  describe('INGREDIENT_UNITS mapping', () => {
    it('should map temperature to degrees Celsius', () => {
      expect(INGREDIENT_UNITS.temperature).toBe('\u00B0C');
    });

    it('should map humidity to percentage', () => {
      expect(INGREDIENT_UNITS.humidity).toBe('%');
    });

    it('should map pressure to hPa', () => {
      expect(INGREDIENT_UNITS.pressure).toBe('hPa');
    });

    it('should map windSpeed to m/s', () => {
      expect(INGREDIENT_UNITS.windSpeed).toBe('m/s');
    });

    it('should map visibility to meters', () => {
      expect(INGREDIENT_UNITS.visibility).toBe('m');
    });

    it('should have null for timestamp (no unit)', () => {
      expect(INGREDIENT_UNITS.timestamp).toBeNull();
    });

    it('should have null for location (no unit)', () => {
      expect(INGREDIENT_UNITS.location).toBeNull();
    });

    it('should have null for condition (no unit)', () => {
      expect(INGREDIENT_UNITS.condition).toBeNull();
    });
  });

  describe('getHeaderWithUnit', () => {
    it('should append unit to temperature header', () => {
      expect(getHeaderWithUnit('temperature')).toBe('temperature (\u00B0C)');
    });

    it('should append unit to humidity header', () => {
      expect(getHeaderWithUnit('humidity')).toBe('humidity (%)');
    });

    it('should return plain name for timestamp (null unit)', () => {
      expect(getHeaderWithUnit('timestamp')).toBe('timestamp');
    });

    it('should return plain name for unknown columns', () => {
      expect(getHeaderWithUnit('customField')).toBe('customField');
    });

    it('should append unit to windSpeed header', () => {
      expect(getHeaderWithUnit('windSpeed')).toBe('windSpeed (m/s)');
    });
  });

  describe('formatColumnName', () => {
    it('should convert camelCase to Title Case', () => {
      expect(formatColumnName('windSpeed')).toBe('Wind Speed');
    });

    it('should capitalize first letter of simple names', () => {
      expect(formatColumnName('temperature')).toBe('Temperature');
    });

    it('should handle multi-word camelCase', () => {
      expect(formatColumnName('conditionDetail')).toBe('Condition Detail');
    });

    it('should handle already capitalized names', () => {
      expect(formatColumnName('Temperature')).toBe('Temperature');
    });
  });

  describe('getFormattedHeader', () => {
    it('should return Title Case with unit for temperature', () => {
      expect(getFormattedHeader('temperature')).toBe('Temperature (\u00B0C)');
    });

    it('should return Title Case without unit for timestamp', () => {
      expect(getFormattedHeader('timestamp')).toBe('Timestamp');
    });

    it('should return Title Case with unit for windSpeed', () => {
      expect(getFormattedHeader('windSpeed')).toBe('Wind Speed (m/s)');
    });

    it('should return Title Case without unit for unknown columns', () => {
      expect(getFormattedHeader('customField')).toBe('Custom Field');
    });
  });
});
