import { cities } from '@riwaq/climate';
import { tariffs as rates, upgrades } from '@riwaq/model';
import type { Database } from '../src';
import { eq } from 'drizzle-orm';
import { randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { locations, passwords, tariffs, upgradeCosts, users } from '../schema';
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

/** The judges' demo account's username. */
export const demoUsername = 'demo';

/**
 * Creates the demo account, or resets its password. The hash uses the API's format
 * (apps/api/src/modules/auth/passwords.ts): a hex salt, a colon and a 64-byte scrypt key.
 */
export async function seedDemo(db: Database, password: string) {
  if (password.length < 10 || password.length > 128)
    throw Error('DEMO_USER_PASSWORD must be 10 to 128 characters.');
  const salt = randomBytes(16).toString('hex');
  const key = (await promisify(scrypt)(password, salt, 64)) as Buffer;
  const passwordHash = salt + ':' + key.toString('hex');
  await db.transaction(async (tx) => {
    const [existing] = await tx.select().from(passwords).where(eq(passwords.username, demoUsername));
    if (existing) {
      await tx.update(passwords).set({ passwordHash }).where(eq(passwords.username, demoUsername));
      return;
    }
    const [user] = await tx
      .insert(users)
      .values({ authProvider: 'password', displayName: 'Demo' })
      .returning();
    await tx.insert(passwords).values({ username: demoUsername, userId: user.id, passwordHash });
  });
}
