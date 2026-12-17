import { cities, fetchWeather, type Weather } from '@riwaq/climate';
import { cell } from '@riwaq/shared';
import type { Redis } from 'ioredis';
export async function forecast(redis: Redis, place: keyof typeof cities, force = false): Promise<Weather> {
  const { lat, lon } = cities[place];
  const grid = cell(lat, lon),
    key = 'weather:forecast:' + grid;
  const cached = force ? null : await redis.get(key);
  if (cached) return JSON.parse(cached);
  const data = await fetchWeather(grid);
  await redis.set(key, JSON.stringify(data), 'EX', 3600);
  return data;
}
export async function refresh(redis: Redis) {
  const results = await Promise.allSettled(
    (Object.keys(cities) as (keyof typeof cities)[]).map((place) => forecast(redis, place, true)),
  );
  if (results.some((r) => r.status === 'rejected')) throw Error('Incomplete forecast refresh');
}
