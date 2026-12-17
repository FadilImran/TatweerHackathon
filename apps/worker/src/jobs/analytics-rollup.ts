import { eq } from 'drizzle-orm';
import { analytics, homes, rooms, type Database } from '@riwaq/db';
import { cities } from '@riwaq/climate';
import { House, peakWindow } from '@riwaq/model';
export async function rollup(db: Database) {
  const period = new Date().toISOString().slice(0, 7) + '-01';
  const groups = new Map<string, typeof analytics.$inferInsert & { owners: Set<string> }>();
  for (const h of await db.select().from(homes)) {
    const entries = await db.select().from(rooms).where(eq(rooms.homeId, h.id)).orderBy(rooms.position);
    if (!entries.length) continue;
    const list = entries.map((r) => ({ ...r, side: r.side ?? undefined }));
    const before = House.evaluate(list, 'base', cities[h.place]).total;
    const after = House.evaluate(list, 'plan', cities[h.place]).total;
    const group = groups.get(h.place) ?? {
      cell: h.place,
      period,
      homes: 0,
      kwhSaved: 0,
      peakKwReduced: 0,
      co2Avoided: 0,
      owners: new Set<string>(),
    };
    group.homes++;
    group.owners.add(h.ownerId);
    const delta = before.energy - after.energy;
    group.kwhSaved += delta;
    group.co2Avoided += delta * (h.settings.carbon ?? 0.3);
    group.peakKwReduced += peakWindow(before) - peakWindow(after);
    groups.set(h.place, group);
  }
  await db.transaction(async (tx) => {
    await tx.delete(analytics).where(eq(analytics.period, period));
    for (const { owners, ...row } of groups.values())
      if (owners.size >= 5) await tx.insert(analytics).values(row);
  });
}
