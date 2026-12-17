import * as T from './thermal';
import type { Climate, Room } from '@riwaq/shared';
export function peakWindow(stats: Pick<T.Stats, 'power'>) {
  let peak = 0;
  stats.power.forEach((p, i) => {
    if (i % 24 >= 14 && i % 24 < 18) peak = Math.max(peak, p);
  });
  return peak;
}
export function outage(r: Room, city: Climate, start: number, initial: number, threshold: number) {
  const s = T.evaluate(r, city),
    temps = [initial];
  for (let hour = 0; hour < 24; hour++) {
    const i = (start + hour) % s.power.length;
    const k = Math.max(0.01, s.transfer[i]);
    const outdoor = city.hours[0][i] + (r.future ? 2 : 0);
    const target = outdoor + s.gain[i] / k;
    temps.push(target + (temps[hour] - target) * Math.exp(-k / s.capacity));
  }
  const found = temps.findIndex((t) => t >= threshold);
  return { temps, cross: found < 0 ? 25 : found, peak: Math.max(...temps) };
}
