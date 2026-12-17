import { z } from 'zod';
import { Room, roomFields } from '@riwaq/shared';
import { cities, loadWeather } from '@riwaq/climate';
import {
  bill,
  equipment,
  evaluate,
  glazing,
  occupied,
  options,
  outage,
  packageFor,
  solar,
  wallTypes,
} from '@riwaq/model';
import type { ToolContext, ToolSpec } from '../types';
const none = z.object({}).strict();
function tool<T extends z.ZodType>(
  name: string,
  description: string,
  input: T,
  run: (args: z.infer<T>, context: ToolContext) => unknown,
): ToolSpec {
  return { name, description, input, run: async (args, ctx) => run(input.parse(args), ctx) };
}
function stats(r: Room, { home }: ToolContext) {
  const s = evaluate(r, cities[home.place]);
  return {
    kwh: s.energy,
    aed: bill(s, home.settings),
    co2Kg: s.energy * (home.settings.carbon ?? 0.3),
    peakWatts: s.peak,
    condensateLitres: s.litres,
  };
}
function payback(cost: number, savings: number) {
  return savings > 0 ? cost / savings : null;
}
const patch = roomFields.omit({ name: true }).partial().strict();
export const tools = [
  tool('get_home_summary', 'Summarize rooms, settings and current annual cooling.', none, (_, ctx) => ({
    location: ctx.home.place,
    rooms: ctx.home.rooms.map(({ plan: { name: _name, ...r } }, i) => ({
      number: i + 1,
      area: r.width * r.depth,
      settings: r,
      ...stats({ ...r, name: 'Room' }, ctx),
    })),
  })),
  tool(
    'simulate_room',
    'Compare proposed settings with current annual usage.',
    z.object({ changes: patch }),
    ({ changes }, ctx) => ({
      baseline: stats(ctx.room, ctx),
      plan: stats(Room.parse({ ...ctx.room, ...changes }), ctx),
    }),
  ),
  tool('compare_upgrades', 'Rank upgrades and simulate a combined package.', none, (_, { room, home }) => {
    const city = cities[home.place];
    const ranked = options(room, city, home.settings);
    const { investment, saved, delta } = packageFor(room, city, home.settings, ranked);
    return {
      ranked: ranked.map((x) => ({
        upgrade: x.key,
        kwhSaved: x.delta,
        aedSaved: x.saved,
        investment: x.investment,
        years: payback(x.investment, x.saved),
      })),
      combined: { investment, aedSaved: saved, kwhSaved: delta, years: payback(investment, saved) },
    };
  }),
  tool('size_ac', 'Estimate nominal AC capacity in BTU/h and unit type.', none, (_, { room, home }) => {
    const unit = equipment(evaluate(room, cities[home.place]).peak);
    return {
      ...unit,
      installed: room.existing,
      type:
        unit.count > 1
          ? 'Zoned split units'
          : room.width * room.depth > 55
            ? 'Ceiling cassette'
            : 'Wall-mounted split',
    };
  }),
  tool(
    'heat_safety',
    'Compare 24-hour AC outages at peak archived temperature. Never use as a safety deadline.',
    z.object({ threshold: z.number().min(20).max(45) }),
    ({ threshold }, { home }) => {
      const city = cities[home.place],
        t = city.hours[0],
        start = t.indexOf(Math.max(...t));
      return home.rooms
        .map(({ plan }, i) => {
          const s = outage(plan, city, start, plan.temp, threshold);
          return { room: i + 1, hoursToThreshold: s.cross > 24 ? null : s.cross, tempAfter3h: s.temps[3] };
        })
        .sort((a, b) => a.tempAfter3h - b.tempAfter3h);
    },
  ),
  tool(
    'solar_sizing',
    'Estimate PV size, matched cooling and payback in AED.',
    z.object({ roofArea: z.number().min(0).max(5000), battery: z.number().min(0).max(500).optional() }),
    ({ roofArea, battery }, { home, room }) => {
      const city = cities[home.place];
      const pv = solar(evaluate(room, city), city, home.settings, {
        roofArea,
        battery: battery ?? 0,
        perKW: 3000,
        perKWh: 950,
      });
      return {
        kw: pv.capacity,
        panels: pv.panels,
        coveragePercent: pv.coverage,
        avoidedKwh: pv.avoided,
        years: payback(pv.investment, pv.savings),
      };
    },
  ),
  tool(
    'get_forecast_plan',
    'Cooling, pre-cooling and ventilation hours for today.',
    none,
    async (_, { room, forecast }) => {
      if (!forecast) return { unavailable: true };
      const day = loadWeather(await forecast(), 1, 'Today');
      const result = evaluate(room, day);
      return result.hourly.map((kwh, hour) => ({
        hour,
        kwh,
        occupied: occupied(room, hour),
        preCool: !!room.precool && hour >= 11 && hour < 14,
        ventilate: day.hours[0][hour] < room.temp - 1 && day.hours[1][hour] < 65,
      }));
    },
  ),
  tool('explain_assumptions', 'Give coefficients and limitations of the screening model.', none, () => ({
    glazing,
    wallTypes,
    weatherYear: 2024,
    humidityTarget: 55,
    shadeTransmittance: 0.36,
    defaultACH: 0.5,
    limitations: 'Simplified hourly model. Actual equipment performance and use vary.',
  })),
];
