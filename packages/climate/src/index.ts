// Open-Meteo, CC BY 4.0. See docs/README.md for attribution and units.
import archive from './2024.json';
import type { Climate } from '@riwaq/shared';
export const cities = archive satisfies Record<string, Climate>;
export const fields = [
  'temperature_2m',
  'relative_humidity_2m',
  'direct_normal_irradiance',
  'diffuse_radiation',
] as const;
export interface Weather {
  latitude: number;
  longitude: number;
  utc_offset_seconds: number;
  hourly: Record<(typeof fields)[number], number[]> & { time: string[] };
}
export function loadWeather(data: Weather, days: number, name: string): Climate {
  const hours = fields.map((f) => data.hourly[f]);
  if (!hours.every((a) => a?.length === 24 * days && a.every(Number.isFinite)))
    throw Error('Incomplete weather');
  const date = data.hourly.time[0].slice(0, 10);
  return {
    name,
    lat: data.latitude,
    lon: data.longitude,
    offset: data.utc_offset_seconds / 3600,
    hours,
    firstDay: 1 + (Date.parse(date) - Date.parse(date.slice(0, 4) + '-01-01')) / 86400000,
  };
}

export * from './weather';
