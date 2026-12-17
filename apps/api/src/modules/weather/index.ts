import { weatherArchive } from '@riwaq/db';
import { cell, coordinates } from '@riwaq/shared';
import { fetchWeather, type Weather } from '@riwaq/climate';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { type Context, type App, fail } from '../../lib/context';
export async function weather(ctx: Context, grid: string, archive = false): Promise<Weather> {
  const key = 'weather:' + (archive ? 'archive:' : 'forecast:') + grid;
  const cached = await ctx.redis?.get(key);
  if (cached) return JSON.parse(cached);
  if (archive) {
    const [stored] = await ctx.db.select().from(weatherArchive).where(eq(weatherArchive.cell, grid));
    if (stored) return stored.data as Weather;
  }
  const data = await fetchWeather(grid, archive).catch(() => fail(502, 'Weather unavailable'));
  if (archive) await ctx.db.insert(weatherArchive).values({ cell: grid, data }).onConflictDoNothing();
  await ctx.redis?.set(key, JSON.stringify(data), 'EX', archive ? 86400 : 1800);
  return data;
}
export function weatherRoutes(app: App, ctx: Context) {
  const querystring = z.object({
    cell: z.string().regex(/^-?\d{1,2}(?:\.\d{1,2})?,-?\d{1,3}(?:\.\d{1,2})?$/),
    year: z.literal('2024').optional(),
  });
  for (const kind of ['forecast', 'archive'])
    app.get('/weather/' + kind, { schema: { querystring } }, async (req) => {
      const [lat, lon] = req.query.cell.split(',').map(Number);
      coordinates.parse({ lat, lon });
      return weather(ctx, cell(lat, lon), kind === 'archive');
    });
}
