import { cell } from '@riwaq/shared';
import type { Weather } from '@riwaq/climate';
import { api } from './api';
const weather = new Map<string, Weather>();
export async function weatherData(
  kind: 'forecast' | 'archive',
  lat: number,
  lon: number,
  signal: AbortSignal,
) {
  const path =
    '/weather/' +
    kind +
    '?cell=' +
    encodeURIComponent(cell(lat, lon)) +
    (kind === 'archive' ? '&year=2024' : '');
  try {
    const data = await api<Weather>(path, 'GET', undefined, signal);
    weather.set(path, data);
    return data;
  } catch (error) {
    const saved = weather.get(path);
    if (
      !saved ||
      signal.aborted ||
      (kind === 'forecast' &&
        saved.hourly.time[0].slice(0, 10) !==
          new Date(Date.now() + saved.utc_offset_seconds * 1000).toISOString().slice(0, 10))
    )
      throw error;
    return saved;
  }
}
