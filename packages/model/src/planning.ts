import * as T from './thermal';
import type { Climate, Room, Settings } from '@riwaq/shared';
import { bill } from './payback';
export { bill, cost } from './payback';
export { tariffs } from '@riwaq/shared';
export { solar } from './solar-pv';
export { outage, peakWindow } from './safety';
const upgrades: [string, string, number, Partial<Room>][] = [
  ['shade', 'Exterior shading', 1200, { shade: true }],
  ['glazing', 'Low-E windows', 3500, { glazing: 'lowe' }],
  ['wall', 'Improved insulation', 4500, { wall: 'insulated' }],
  ['inverter', 'Inverter AC', 3000, { inverter: true }],
  ['service', 'Service the AC', 160, { filter: 'clean', service: 0 }],
  ['coolRoof', 'Reflective roof', 1800, { coolRoof: true }],
];
const passive: [string, string, string][] = [
  ['tower', 'Barjeel', 'Wind tower adds 1.4 air changes per hour in cooler, drier weather.'],
  ['screen', 'Mashrabiya', 'Screens reduce incoming window sunlight by 42%.'],
  ['court', 'Shaded courtyard', 'A shaded inner court reduces window sunlight by 13%.'],
  ['thick', 'Thick walls', 'Higher effective thermal mass and 22% less wall conduction.'],
  ['arcade', 'Riwaq colonnade', 'A covered walkway reduces window sunlight by 27%.'],
  ['night', 'Night ventilation', 'Adds 2.3 air changes per hour from 20:00 to 06:00 when cool and dry.'],
];
function options(room: Room, city: Climate, state: Settings) {
  const ref = T.evaluate(room, city);
  const all = upgrades.filter(([key]) => key !== 'coolRoof' || room.top);
  if (room.floors && room.ratios) {
    const best = (possibilities: Partial<Room>[]) =>
      possibilities
        .map((patch) => ({ patch, use: T.evaluate({ ...room, ...patch }, city).energy }))
        .sort((a, b) => a.use - b.use)[0].patch;
    all.push(['orient', 'Rotate building', 0, best(T.directions.map((_, facing) => ({ facing })))]);
    all.push([
      'trim',
      'Reduce glazing',
      2500,
      best(
        room.ratios!.map((_, j) => ({ ratios: room.ratios!.map((x, i) => (i === j ? Math.min(15, x) : x)) })),
      ),
    ]);
    const prices: Record<string, number> = {
      tower: 12000,
      screen: 4500,
      court: 18000,
      thick: 9000,
      arcade: 15500,
      night: 0,
    };
    for (const [key, label] of passive) all.push([key, label, prices[key], { [key]: true }]);
  }
  if (room.temp < 27) all.push(['warmer', 'Raise target by 1°C', 0, { temp: room.temp + 1 }]);
  return all
    .map(([key, label, price, patch]) => {
      const result = T.evaluate({ ...room, ...patch }, city);
      const investment = state.prices?.[key] ?? price;
      const saved = bill(ref, state) - bill(result, state);
      return {
        key,
        label,
        patch,
        investment,
        saved,
        delta: ref.energy - result.energy,
        roi: investment ? saved / investment : Infinity,
      };
    })
    .filter((x) => x.delta > 0.01)
    .sort((a, b) => b.roi - a.roi || b.saved - a.saved);
}
function packageFor(room: Room, city: Climate, state: Settings, choices = options(room, city, state)) {
  const plan: Room = Object.assign({}, room, ...choices.map((o) => o.patch));
  const start = T.evaluate(room, city),
    after = T.evaluate(plan, city);
  return {
    plan,
    investment: choices.reduce((sum, o) => sum + o.investment, 0),
    saved: bill(start, state) - bill(after, state),
    delta: start.energy - after.energy,
  };
}
function sumStats(stats: T.Stats[]) {
  const power = stats[0].power.map((_, i) => stats.reduce((s, r) => s + r.power[i], 0));
  const sum = (key: 'energy' | 'litres') => stats.reduce((s, r) => s + r[key], 0);
  return {
    energy: sum('energy'),
    litres: sum('litres'),
    power,
    days: stats[0].days,
    hourly: stats[0].hourly.map((_, i) => stats.reduce((s, r) => s + r.hourly[i], 0)),
    months: T.monthDays.map((_, i) => ({
      energy: stats.reduce((s, r) => s + r.months[i].energy, 0),
      litres: stats.reduce((s, r) => s + r.months[i].litres, 0),
    })),
  };
}
function parseBill(text: string) {
  const normalized = text
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[,\u066c]/g, '')
    .replace(/\u066b/g, '.');
  const number = '(\\d+(?:\\.\\d+)?)',
    unit = '(?:k\\s*w\\s*h|ك\\s*\\.?و\\.?س|كيلوواط)';
  for (const pattern of [
    number + '\\s*' + unit,
    unit + '\\s*[:\\-]?\\s*' + number,
    '(?:electricity consumption|الاستهلاك)\\s*[:\\-]?\\s*' + number,
  ]) {
    const m = normalized.match(new RegExp(pattern, 'i'));
    if (m) return Number(m[1]);
  }
  return null;
}
export { upgrades, passive, options, packageFor, sumStats, parseBill };
