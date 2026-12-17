import { tariffs, type Settings } from '@riwaq/shared';
import { monthDays } from './thermal';
function cost(kwh: number, index: number, settings: Settings) {
  const [, green, red, limit] = tariffs[settings.rate ?? 'flat'] || tariffs.flat;
  if (!green || !red || !limit) return kwh * settings.tariff;
  const remaining = Math.max(0, (limit - (settings.otherDaily || 0)) * monthDays[index]);
  return green * Math.min(remaining, kwh) + red * Math.max(0, kwh - remaining);
}
function bill(stats: { months: { energy: number }[] }, settings: Settings, index = -1) {
  if (index >= 0) return cost(stats.months[index].energy, index, settings);
  return stats.months.reduce((sum, m, i) => sum + cost(m.energy, i, settings), 0);
}
export { cost, bill };
