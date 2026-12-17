import { Planning, Thermal } from '@riwaq/model';
import type { Room } from '@riwaq/shared';
import { arabic, project, type Entry, type Stats } from './store';

export const fmt = (n: number, digits = 0) => n.toLocaleString('en-US', { maximumFractionDigits: digits });
export const esc = (s: unknown) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
export const clock = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
export const digits = (value: number) => fmt(value, Math.abs(value) < 10 ? 2 : 1);
export const hours = Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i, clock(i)]));

export const how = {
  shade: 'Block sunlight outside before it heats the glass.',
  glazing: 'A coating lets light in and keeps more heat out.',
  wall: 'Slow heat entering through the walls and roof.',
  inverter: 'Use an AC that adjusts its speed to save power.',
  warmer: 'One degree warmer means the AC has less work to do.',
};
export type Toggle = 'shade' | 'glazing' | 'wall' | 'inverter';
export const toggles: [Toggle, string, string][] = [
  ['shade', 'Exterior shading', 'blinds'],
  ['glazing', 'Low-E windows', 'panels-top-left'],
  ['wall', 'Improved insulation', 'brick-wall'],
  ['inverter', 'Inverter AC', 'air-vent'],
];
export const toggleOn = (r: Room, k: Toggle) =>
  k === 'glazing' ? r.glazing === 'lowe' : k === 'wall' ? r.wall === 'insulated' : r[k];
export function setToggle(r: Room, k: Toggle, on: boolean, entry: Entry) {
  if (k === 'glazing') r.glazing = on ? 'lowe' : entry.base.glazing === 'double' ? 'double' : 'single';
  else if (k === 'wall') r.wall = on ? 'insulated' : entry.base.wall === 'block' ? 'block' : 'standard';
  else r[k] = on;
}

/** Yearly totals: a room's Stats or a whole-house sum. */
export type Totals = Pick<Stats, 'energy' | 'litres'> & { months: { energy: number; litres: number }[] };
/** Scales yearly stats to the selected period (day, month or year). */
export function periodView(stats: Totals) {
  const month = project.period === 'month' ? (project.month ?? new Date().getMonth()) : -1;
  const scale = project.period === 'day' ? 1 / 366 : 1;
  const source = month < 0 ? stats : stats.months[month];
  return {
    energy: source.energy * scale,
    litres: source.litres * scale,
    cost: Planning.bill(stats, project, month) * scale,
  };
}
export function monthName() {
  return new Date(2024, project.month ?? new Date().getMonth(), 1).toLocaleDateString(
    arabic() ? 'ar-AE' : 'en-GB',
    { month: 'short' },
  );
}
export const periodLabel = () =>
  project.period === 'year' ? 'Yearly' : project.period === 'month' ? 'Monthly' : 'Daily';

export type Figure = {
  icon: 'zap' | 'leaf' | 'wallet' | 'droplets';
  label: string;
  value: number;
  unit: string;
  diff: number | null;
  cls: string;
};
/** The four impact figures and the equivalents line, shared by React and legacy markup. */
export function impactFigures(nowStats: Totals, baseStats: Totals) {
  const now = periodView(nowStats),
    base = periodView(baseStats);
  const change = base.energy - now.energy;
  const stats: Figure[] = [
    { icon: 'zap', label: 'Electricity', value: now.energy, unit: 'kWh', diff: change, cls: 'electric' },
    {
      icon: 'leaf',
      label: 'CO₂ emissions',
      value: now.energy * project.carbon!,
      unit: 'kg',
      diff: change * project.carbon!,
      cls: 'co2',
    },
    {
      icon: 'wallet',
      label: 'Cooling cost',
      value: now.cost,
      unit: 'AED',
      diff: base.cost - now.cost,
      cls: 'cost',
    },
    { icon: 'droplets', label: 'AC condensate', value: now.litres, unit: 'L', diff: null, cls: 'water' },
  ];
  const equivalents = arabic()
    ? `يعادل الأثر الكربوني ${fmt((Math.abs(change) * project.carbon!) / 22, 1)} شجرة لمدة سنة · مياه التكثيف تكفي لري نخلة ${fmt(now.litres / 100, 1)} يوم تقريباً`
    : `CO₂ ${change < 0 ? 'increase' : 'avoided'} ≈ ${fmt((Math.abs(change) * project.carbon!) / 22, 1)} tree-years · Condensate ≈ ${fmt(now.litres / 100, 1)} days of watering one date palm`;
  return { stats, equivalents };
}

export function unitText(stats: Stats) {
  const spec = Thermal.equipment(stats.peak);
  if (!spec.count) return 'No cooling load in this scenario';
  return `${spec.count} × ${fmt(spec.size)} BTU/h`;
}
export function unitType(r: Room, stats: Stats) {
  const spec = Thermal.equipment(stats.peak);
  return spec.count > 1
    ? 'Zoned split units'
    : r.width * r.depth > 55
      ? 'Ceiling cassette'
      : 'Wall-mounted split';
}

/** Day of the year (1-based) for a yyyy-mm-dd date, as the 3D daylight expects. */
export const dayOfYear = (date: string) =>
  (Date.parse(date) - Date.parse(date.slice(0, 4) + '-01-01')) / 86400000 + 1;
/** 16.25 → "16:15". */
export const hourText = (hour: number) =>
  clock(Math.floor(hour)).slice(0, 3) + String((hour * 60) % 60).padStart(2, '0');
