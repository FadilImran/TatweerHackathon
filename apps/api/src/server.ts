import { config, localSystem } from './config';
import { buildApp } from './app';
import { openDatabase, seedDemo, sessions } from '@riwaq/db';
import { jobQueue } from '@riwaq/shared';
import { Redis } from 'ioredis';
import { Queue } from 'bullmq';
import { resolve } from 'node:path';
import { startLocalJobs } from './local-jobs';
import { mkdir } from 'node:fs/promises';
const c = config(process.env);
const dir = resolve(import.meta.dirname, '../../..', c.LOCAL_DB_DIR ?? '.local/postgres');
if (!c.DATABASE_URL) await mkdir(dir, { recursive: true });
// In production the server applies migrations and the seed itself on every start. Both are
// idempotent, so a missed pre-deploy step cannot leave the database without tables.
const database = await openDatabase(c.DATABASE_URL, dir, c.NODE_ENV === 'production');
if (c.NODE_ENV === 'production' && process.env.DEMO_USER_PASSWORD)
  await seedDemo(database.db, process.env.DEMO_USER_PASSWORD);
const redis = c.REDIS_URL ? new Redis(c.REDIS_URL, { maxRetriesPerRequest: 1 }) : undefined;
const queue = c.REDIS_URL ? new Queue(jobQueue, { connection: { url: c.REDIS_URL } }) : undefined;
// Without Redis, reports and retention clean-up run in this process, in production too.
const localJobs = queue ? undefined : startLocalJobs(database.db);
// The local system signs everyone out when it stops: each launch starts from the sign-in page.
// A page refresh keeps the session, because the API keeps running. A hosted deploy keeps sessions.
if (localSystem(c)) await database.db.delete(sessions);
const server = await buildApp({ config: c, db: database.db, redis, queue, localJobs });
for (const signal of ['SIGTERM', 'SIGINT'] as const)
  process.once(signal, async () => {
    await server.close();
    await localJobs?.close();
    await queue?.close();
    redis?.disconnect();
    await database.close();
  });
await server.listen({ port: c.PORT, host: c.HOST });
