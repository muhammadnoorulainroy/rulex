/**
 * Ingredient Units Mapping
 * Maps ingredient/variable names to their display units
 */

const INGREDIENT_UNITS = {
  // Temperature
  temperature: '°C',
  tempMin: '°C',
  tempMax: '°C',
  feelsLike: '°C',

  // Humidity
  humidity: '%',

  // Pressure
  pressure: 'hPa',

  // Wind
  windSpeed: 'm/s',
  windDirection: '°',

  // Visibility
  visibility: 'm',

  // Percentage/ratios
  clouds: '%',

  // Time intervals
  interval: 'min',
  minutes: 'min',
  duration: 'min',

  // Room sensor (enrichment-prefixed)
  roomTemperature: '°C',
  roomHumidity: '%',

  // No units needed for these
  timestamp: null,
  zone: null,
  roomZone: null,
  location: null,
  condition: null,
  conditionDetail: null,
  motionDetected: null,
  roomPresence: null,
  roomDeviceId: null,
};

/**
 * Get formatted header with unit if applicable
 * @param {string} columnName - Column name
 * @returns {string} Formatted header with unit
 */
function getHeaderWithUnit(columnName) {
  const unit = INGREDIENT_UNITS[columnName];
  if (unit) {
    return `${columnName} (${unit})`;
  }
  return columnName;
}

/**
 * Convert camelCase to Title Case
 * @param {string} str - camelCase string
 * @returns {string} Title Case string
 */
function formatColumnName(str) {
  return str
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (match) => match.toUpperCase())
    .trim();
}

/**
 * Get fully formatted header: Title Case + Unit
 * @param {string} columnName - Column name
 * @returns {string} Formatted header
 */
function getFormattedHeader(columnName) {
  const titleCase = formatColumnName(columnName);
  const unit = INGREDIENT_UNITS[columnName];
  if (unit) {
    return `${titleCase} (${unit})`;
  }
  return titleCase;
}

module.exports = {
  INGREDIENT_UNITS,
  getHeaderWithUnit,
  formatColumnName,
  getFormattedHeader,
};
