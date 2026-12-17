import { cities } from '@riwaq/climate';
import { tariffs as rates, upgrades } from '@riwaq/model';
import type { Database } from '../src';
import { locations, tariffs, upgradeCosts } from '../schema';
export async function seed(db: Database) {
  await db
    .insert(locations)
    .values(Object.entries(cities).map(([id, { name, lat, lon }]) => ({ id, name, lat, lon })))
    .onConflictDoNothing();
  await db
    .insert(tariffs)
    .values(
      Object.entries(rates).map(([id, [customerType, ...tiers]]) => ({
        id,
        customerType,
        tiers,
        utility: 'Abu Dhabi',
        validFrom: '2025-01-01',
      })),
    )
    .onConflictDoNothing();
  await db
    .insert(upgradeCosts)
    .values(
      upgrades.map(([id, , price]) => ({
        id,
        unit: 'AED',
        costLow: price,
        costHigh: price,
        region: 'AE',
        validFrom: '2025-01-01',
      })),
    )
    .onConflictDoNothing();
}
