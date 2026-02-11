/**
 * Sun Calculator
 * Calculates sunrise, sunset, and related times for a given location
 */

const SunCalc = require('suncalc');
const logger = require('../../utils/logger');

/**
 * Get sun times for a location
 * @param {number} lat - Latitude
 * @param {number} lng - Longitude
 * @param {Date} [date] - Date (defaults to today)
 * @returns {Object} Sun times
 */
function getSunTimes(lat, lng, date = new Date()) {
  const times = SunCalc.getTimes(date, lat, lng);

  return {
    sunrise: times.sunrise,
    sunset: times.sunset,
    solarNoon: times.solarNoon,
    dawn: times.dawn, // Morning civil twilight starts
    dusk: times.dusk, // Evening civil twilight ends
    goldenHour: times.goldenHour, // Evening golden hour starts
    goldenHourEnd: times.goldenHourEnd, // Morning golden hour ends
  };
}

/**
 * Get delay in milliseconds until a specific sun event
 * @param {string} event - 'sunrise' | 'sunset' | 'dawn' | 'dusk'
 * @param {number} lat - Latitude
 * @param {number} lng - Longitude
 * @param {number} [offsetMinutes=0] - Offset in minutes (positive = after, negative = before)
 * @returns {{ delayMs: number, eventTime: Date, isToday: boolean }}
 */
function getDelayUntilSunEvent(event, lat, lng, offsetMinutes = 0) {
  const now = new Date();
  let times = getSunTimes(lat, lng, now);
  let eventTime = times[event];

  if (!eventTime) {
    throw new Error(`Unknown sun event: ${event}`);
  }

  // Apply offset
  eventTime = new Date(eventTime.getTime() + offsetMinutes * 60 * 1000);

  // If event already passed today, calculate for tomorrow
  let isToday = true;
  if (eventTime <= now) {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    times = getSunTimes(lat, lng, tomorrow);
    eventTime = new Date(times[event].getTime() + offsetMinutes * 60 * 1000);
    isToday = false;
  }

  const delayMs = eventTime.getTime() - now.getTime();

  logger.debug(
    {
      event,
      eventTime: eventTime.toISOString(),
      delayMs,
      isToday,
      lat,
      lng,
    },
    'Calculated sun event delay'
  );

  return { delayMs, eventTime, isToday };
}

/**
 * Get next occurrence of a sun event
 * @param {string} event - Sun event type
 * @param {number} lat - Latitude
 * @param {number} lng - Longitude
 * @param {number} [offsetMinutes=0] - Offset in minutes
 * @returns {Date} Next event time
 */
function getNextSunEvent(event, lat, lng, offsetMinutes = 0) {
  const { eventTime } = getDelayUntilSunEvent(event, lat, lng, offsetMinutes);
  return eventTime;
}

/**
 * Default locations for common cities
 */
const LOCATIONS = {
  'Saint-Etienne': { lat: 45.4397, lng: 4.3872 },
  Paris: { lat: 48.8566, lng: 2.3522 },
  Lyon: { lat: 45.764, lng: 4.8357 },
  London: { lat: 51.5074, lng: -0.1278 },
  'New York': { lat: 40.7128, lng: -74.006 },
};

/**
 * Get location coordinates
 * @param {string|Object} location - Location name or {lat, lng}
 * @returns {{ lat: number, lng: number }}
 */
function getLocationCoords(location) {
  if (typeof location === 'object' && location.lat && location.lng) {
    return location;
  }

  if (typeof location === 'string') {
    // Check predefined locations
    if (LOCATIONS[location]) {
      return LOCATIONS[location];
    }

    // Try to parse "lat,lng" format
    const parts = location.split(',').map((p) => parseFloat(p.trim()));
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      return { lat: parts[0], lng: parts[1] };
    }
  }

  // Default to Saint-Etienne
  logger.warn({ location }, 'Unknown location, defaulting to Saint-Etienne');
  return LOCATIONS['Saint-Etienne'];
}

module.exports = {
  getSunTimes,
  getDelayUntilSunEvent,
  getNextSunEvent,
  getLocationCoords,
  LOCATIONS,
};
