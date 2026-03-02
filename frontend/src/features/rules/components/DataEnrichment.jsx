import { Input } from '@/shared/components/ui/Input';
import LocationPicker from './LocationPicker';

/**
 * Data Enrichment Component
 * Allows time-based triggers to fetch additional data (sensor/weather)
 */
export default function DataEnrichment({ value = {}, onChange, errors = {} }) {
  const sensorEnabled = value?.sensor?.enabled || false;
  const weatherEnabled = value?.weather?.enabled || false;

  const handleSensorToggle = (enabled) => {
    onChange({
      ...value,
      sensor: enabled ? { enabled: true, zone: value?.sensor?.zone || '' } : { enabled: false },
    });
  };

  const handleSensorZoneChange = (zone) => {
    onChange({
      ...value,
      sensor: { enabled: true, zone },
    });
  };

  const handleWeatherToggle = (enabled) => {
    onChange({
      ...value,
      weather: enabled
        ? { enabled: true, location: value?.weather?.location || null }
        : { enabled: false },
    });
  };

  const handleWeatherLocationChange = (location) => {
    onChange({
      ...value,
      weather: { enabled: true, location },
    });
  };

  return (
    <div className="mt-4 space-y-4 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
      <div>
        <h4 className="text-sm font-semibold text-slate-300 mb-1">Enrich with Data (Optional)</h4>
        <p className="text-xs text-slate-500">
          Add sensor or weather data to make this scheduled trigger more useful
        </p>
      </div>

      {/* Sensor Data */}
      <div className="space-y-2">
        <label className="flex items-center gap-2 cursor-pointer group">
          <input
            type="checkbox"
            checked={sensorEnabled}
            onChange={(e) => handleSensorToggle(e.target.checked)}
            className="h-4 w-4 rounded border-white/[0.15] bg-white/[0.05] text-emerald-500 focus:ring-2 focus:ring-emerald-500/30 focus:ring-offset-0 transition-all cursor-pointer"
          />
          <span className="text-sm text-slate-300 group-hover:text-white transition-colors">
            Room Temperature & Humidity
          </span>
        </label>

        {sensorEnabled && (
          <div className="ml-6 mt-2">
            <Input
              label="Zone / Room Name"
              value={value?.sensor?.zone || ''}
              onChange={(e) => handleSensorZoneChange(e.target.value)}
              placeholder="Living Room"
              hint="Optional - leave empty to get latest from any zone"
              error={errors?.sensorZone}
            />
          </div>
        )}
      </div>

      {/* Weather Data */}
      <div className="space-y-2">
        <label className="flex items-center gap-2 cursor-pointer group">
          <input
            type="checkbox"
            checked={weatherEnabled}
            onChange={(e) => handleWeatherToggle(e.target.checked)}
            className="h-4 w-4 rounded border-white/[0.15] bg-white/[0.05] text-emerald-500 focus:ring-2 focus:ring-emerald-500/30 focus:ring-offset-0 transition-all cursor-pointer"
          />
          <span className="text-sm text-slate-300 group-hover:text-white transition-colors">
            Current Weather Conditions
          </span>
        </label>

        {weatherEnabled && (
          <div className="ml-6 mt-2">
            <LocationPicker
              location={value?.weather?.location || null}
              onChange={handleWeatherLocationChange}
              error={errors?.weatherLocation}
            />
          </div>
        )}
      </div>
    </div>
  );
}
