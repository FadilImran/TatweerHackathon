import * as T from './thermal';
import type { Climate, Settings } from '@riwaq/shared';
import { cost, bill } from './payback';
export function solar(
  stats: T.Stats,
  city: Climate,
  settings: Settings,
  config: { roofArea: number; panels?: number; battery: number; perKW: number; perKWh: number },
) {
  const { roof } = T.sunData(city);
  const yieldPerKW = roof.reduce((s, n) => s + n, 0) * 0.0008;
  const matched = yieldPerKW ? Math.ceil(stats.energy / yieldPerKW / 0.45) : 0;
  const panels = Math.min(Math.floor(config.roofArea / 2.2), config.panels ?? matched);
  const capacity = panels * 0.45;
  let stored = 0,
    generated = 0,
    avoided = 0;
  const curve = Array<number>(24).fill(0),
    grid = Array<number>(12).fill(0);
  stats.power.forEach((kWh, i) => {
    const pv = roof[i] * capacity * 0.0008;
    const direct = Math.min(pv, kWh);
    const discharge = Math.min(stored, kWh - direct);
    stored = Math.min(config.battery, stored - discharge + (pv - direct) * 0.9);
    generated += pv;
    avoided += direct + discharge;
    curve[i % 24] += pv / stats.days;
    grid[T.monthOf[i]] += kWh - direct - discharge;
  });
  const savings = bill(stats, settings) - grid.reduce((s, kwh, i) => s + cost(kwh, i, settings), 0);
  return {
    matched,
    panels,
    capacity,
    generated,
    avoided,
    savings,
    curve,
    coverage: stats.energy ? (avoided / stats.energy) * 100 : 0,
    investment: config.perKW * capacity + config.battery * config.perKWh,
  };
}
