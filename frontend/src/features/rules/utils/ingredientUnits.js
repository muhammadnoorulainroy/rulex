/**
 * Ingredient Units Mapping
 * Defines display units for template variables
 */

export const INGREDIENT_UNITS = {
  // Temperature
  temperature: '°C',
  feelsLike: '°C',
  tempMin: '°C',
  tempMax: '°C',

  // Humidity
  humidity: '%',

  // Pressure
  pressure: ' hPa',

  // Wind
  windSpeed: ' m/s',
  windDirection: '°',

  // Visibility
  visibility: ' m',

  // Cloud coverage
  clouds: '%',

  // Duration
  duration: ' min',
  duration_minutes: ' min',
  interval: ' min',
  minutes: ' min',

  // Time offsets
  offsetMinutes: ' min',

  // Room sensor (enrichment-prefixed to avoid collision with weather)
  roomTemperature: '°C',
  roomHumidity: '%',

  // Angles/Degrees (without space for degree symbol)
  deg: '°',
};

/**
 * Get the full ingredient template with units
 * @param {string} ingredientName - The ingredient name (e.g., "temperature")
 * @returns {string} - Template with units (e.g., "{{temperature}}°C")
 */
export function getIngredientTemplate(ingredientName) {
  const unit = INGREDIENT_UNITS[ingredientName] || '';
  return `{{${ingredientName}}}${unit}`;
}

/**
 * Get display label for ingredient with unit hint
 * @param {string} ingredientName - The ingredient name
 * @returns {string} - Display label (e.g., "temperature (°C)")
 */
export function getIngredientLabel(ingredientName) {
  const unit = INGREDIENT_UNITS[ingredientName];
  if (!unit) return ingredientName;

  const trimmedUnit = unit.trim();
  return `${ingredientName} (${trimmedUnit})`;
}

/**
 * Format ingredient name for display
 * Converts camelCase to Title Case
 */
export function formatIngredientName(name) {
  // Handle common abbreviations
  const specialCases = {
    tempMin: 'Temp Min',
    tempMax: 'Temp Max',
    feelsLike: 'Feels Like',
    windSpeed: 'Wind Speed',
    windDirection: 'Wind Direction',
    roomTemperature: 'Room Temperature',
    roomHumidity: 'Room Humidity',
    roomPresence: 'Room Presence',
    roomZone: 'Room Zone',
    roomDeviceId: 'Room Device ID',
  };

  if (specialCases[name]) {
    return specialCases[name];
  }

  // Convert camelCase to Title Case
  return name
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (str) => str.toUpperCase())
    .trim();
}
