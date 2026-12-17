import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import * as tables from '../schema';
import { seed } from '../seed';
export * from '../schema';
const options = { schema: tables, casing: 'snake_case' } as const;
const migrationsFolder = fileURLToPath(new URL('../migrations/', import.meta.url));
const postgres = (pool: Pool) => drizzle(pool, options);
export type Database = ReturnType<typeof postgres>;
export async function openDatabase(url?: string, dir?: string, initialize = false) {
  if (url) {
    const pool = new Pool({ connectionString: url });
    const db = postgres(pool);
    if (initialize) {
      await migrate(db, { migrationsFolder });
      await seed(db);
      await pool.query('CREATE EXTENSION IF NOT EXISTS postgis');
      await pool.query(
        'CREATE OR REPLACE VIEW home_locations AS SELECT homes.id, ST_SetSRID(ST_MakePoint(round(lon::numeric,2)::float,round(lat::numeric,2)::float),4326) AS location FROM homes JOIN locations ON homes.place=locations.id',
      );
    }
    return { db, close: () => pool.end() };
  }
  const [{ PGlite }, adapter, migrator] = await Promise.all([
    import('@electric-sql/pglite'),
    import('drizzle-orm/pglite'),
    import('drizzle-orm/pglite/migrator'),
  ]);
  const client = new PGlite(dir);
  const local = adapter.drizzle(client, options);
  await migrator.migrate(local, { migrationsFolder });
  // Both adapters execute the same PostgreSQL statements. Drizzle tags their session types by driver.
  const db = local as unknown as Database;
  await seed(db);
  return { db, close: () => client.close() };
}

export * from './secrets';
