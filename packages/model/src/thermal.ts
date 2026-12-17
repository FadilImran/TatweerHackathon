/* Screening model. SI units throughout, except the final AC product size. */
import { wallTypes, glazing, type Room, type Climate } from '@riwaq/shared';
import { humidityRatio, sunData } from './sun';
export { solarPosition, sunData } from './sun';
export { baseRoom, wallTypes, glazing, directions } from '@riwaq/shared';
export { equipment } from './sizing';
export type Stats = ReturnType<typeof simulate>;
function occupied(room: Pick<Room, 'start' | 'end'>, hour: number) {
  if (room.start === room.end) return true;
  return room.start < room.end
    ? hour >= room.start && hour < room.end
    : hour >= room.start || hour < room.end;
}

const monthDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const monthOf = Uint8Array.from(monthDays.flatMap((days, i) => Array(days * 24).fill(i)));
const results = new WeakMap<Climate, Map<string, Stats>>();
function evaluate(r: Room, city: Climate) {
  let cache = results.get(city);
  if (!cache) {
    cache = new Map();
    results.set(city, cache);
  }
  const key = JSON.stringify(r);
  const hit = cache.get(key);
  if (hit) return hit;
  const result = simulate(r, city);
  if (cache.size >= 48) cache.delete(cache.keys().next().value!);
  cache.set(key, result);
  return result;
}
function efficiency(r: Room) {
  const ageLoss = Math.min(0.18, Math.max(0, (r.age || 0) - 4) * 0.009);
  const serviceLoss = Math.min(0.1, Math.max(0, (r.service || 0) - 6) * 0.004);
  const filterLoss = { clean: 0, dusty: 0.05, blocked: 0.12 }[r.filter ?? 'clean'] || 0;
  return (r.inverter ? Math.max(3.9, r.cop) : r.cop) * (1 - ageLoss - serviceLoss - filterLoss);
}
function simulate(r: Room, city: Climate) {
  const { normals, roof, moisture } = sunData(city);
  const temperature = city.hours[0];
  const footprint = r.width * r.depth;
  const floors = r.floors || 1;
  const area = footprint * floors;
  const wall = wallTypes[r.wall],
    glass = glazing[r.glazing];
  const surfaces = [r.width, r.depth, r.width, r.depth].map((w, j) =>
    j < r.exposed ? Math.max(0, w * r.height * floors - (r.shared?.[j] || 0)) : 0,
  );
  const windows = r.ratios
    ? surfaces.map((s, i) => (s * r.ratios![i]) / 100)
    : [Math.min(surfaces[0], r.glass), 0, 0, 0];
  const ext = surfaces.map((s, i) => Math.max(0, s - windows[i]));
  const shadeFactor =
    (r.shade ? 0.36 : 1) *
    (1 - (r.obstruction || 0) / 100) *
    (r.screen ? 0.58 : 1) *
    (r.arcade ? 0.73 : 1) *
    (r.court ? 0.87 : 1);
  const conductance =
    ext.reduce((sum, m) => sum + m, 0) * wall.u * (r.thick ? 0.78 : 1) +
    windows.reduce((a, b) => a + b, 0) * glass.u +
    (r.top ? footprint * wall.roof : 0);
  const massFlow = (area * r.height * (r.ach ?? 0.5) * 1.18) / 3600;
  const targetHumidity = humidityRatio(r.temp, 55);
  const cop = efficiency(r);
  const months = monthDays.map(() => ({ energy: 0, litres: 0, peak: 0 }));
  const power = new Float64Array(temperature.length);
  const temperatures = new Float32Array(temperature.length);
  const gain = new Float32Array(temperature.length);
  const transfer = new Float32Array(temperature.length);
  const capacity = area * (r.thick ? 105 : 52);
  const calibration = r.calibration ?? 1;
  let indoor = r.temp;
  let peak = 0,
    energy = 0,
    litres = 0,
    peakHour = 0;
  const components = [0, 0, 0, 0];
  const hourly = Array<number>(24).fill(0);
  const sunlight = Array<number>(24).fill(0);
  const weather = Array<number>(24).fill(0);
  const days = temperature.length / 24;
  for (let i = 0; i < temperature.length; i++) {
    const h = i % 24;
    const outside = temperature[i] + (r.future ? 2 : 0);
    let solar = 0;
    for (let j = 0; j < r.exposed; j++)
      solar += normals[(r.facing + j) % 4][i] * windows[j] * glass.solar * shadeFactor;
    weather[h] += outside / days;
    sunlight[h] += solar / days;

    let absorbed = r.top ? footprint * wall.roof * roof[i] * (r.coolRoof ? 0.011 : 0.025) : 0;
    for (let j = 0; j < r.exposed; j++) absorbed += ext[j] * wall.u * normals[(r.facing + j) % 4][i] * 0.025;

    const active = occupied(r, h);
    const internal = active ? r.people * 75 + r.equipment + (r.fan ? 45 : 0) : 0;
    const cooler = outside < indoor - 1 && city.hours[1][i] < 65;
    const ventilation = cooler ? (r.tower ? 1.4 : 0) + (r.night && (h >= 20 || h < 6) ? 2.3 : 0) : 0;
    const airFlow = massFlow + (area * r.height * ventilation * 1.18) / 3600;
    const transmission = conductance + airFlow * 1006;
    const incoming = solar + absorbed + internal + (r.partitionWatts || 0);
    transfer[i] = transmission;
    gain[i] = incoming;
    // Effective heat capacity is in Wh/K. Exact free response over one hour.
    const decay = Math.exp(-transmission / capacity);
    const free =
      outside + (indoor - outside) * decay + (incoming * (1 - decay)) / Math.max(0.001, transmission);
    const early = r.precool && h >= 11 && h < 14;
    const target = r.temp + (early ? -1.5 : r.precool && h >= 14 && h < 18 ? 1 : 0);
    const sensible = active ? Math.max(0, (free - target) * capacity) : 0;
    indoor = free - sensible / capacity;
    temperatures[i] = indoor;
    if (!active) continue;
    const skin = conductance * (outside - target) + absorbed;
    const air = airFlow * 1006 * (outside - target);
    const latent =
      sensible > 0 ? Math.max(0, airFlow * (moisture[i] - targetHumidity) * 2450000 + r.people * 55) : 0;
    const load = sensible + latent;
    // Allow three hours of pull-down for the nominal equipment estimate.
    const design = Math.min(load, Math.max(0, skin + solar + air + internal) + latent + sensible / 3);
    if (design > peak) {
      peak = design;
      peakHour = h;
    }
    const kWh = ((load / cop + (r.fan ? 45 : 0)) * calibration) / 1000;
    const water = (latent * 3600) / 2450000;
    power[i] = kWh;
    hourly[h] += kWh / days;
    energy += kWh;
    litres += water;
    const m = months[monthOf[i] ?? 0];
    m.energy += kWh;
    m.litres += water;
    m.peak = Math.max(m.peak, kWh);
    components[0] += solar;
    components[1] += Math.max(0, skin);
    components[2] += Math.max(0, air) + latent;
    components[3] += internal;
  }
  return {
    energy,
    litres,
    hourly,
    peak,
    peakHour,
    components,
    sunlight,
    weather,
    days,
    months,
    power,
    temperatures,
    capacity,
    transfer,
    gain,
    cop,
  };
}
export { occupied, evaluate, efficiency, monthDays, monthOf };
