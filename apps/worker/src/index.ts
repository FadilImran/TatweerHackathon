import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';
import { openDatabase } from '@riwaq/db';
import { jobQueue } from '@riwaq/shared';
import { sendNotifications } from './jobs/daily-coach';
import { refresh } from './jobs/weather-refresh';
import { render } from './jobs/report-render';
import { rollup } from './jobs/analytics-rollup';
import { cleanup } from './jobs/retention-cleanup';

const { REDIS_URL, DATABASE_URL } = process.env;
if (!REDIS_URL || !DATABASE_URL) throw Error('Set REDIS_URL and DATABASE_URL to start the worker.');
const redis = new Redis(REDIS_URL, { maxRetriesPerRequest: 2 });
const { db, close } = await openDatabase(DATABASE_URL);
const connection = { url: REDIS_URL };
const queue = new Queue(jobQueue, { connection });
const tasks: Record<string, (payload: { id: string }) => Promise<void>> = {
  'weather-refresh': () => refresh(redis),
  'daily-coach': () => sendNotifications(db, redis, false),
  'bill-reminder': () => sendNotifications(db, redis, true),
  'report-render': ({ id }) => render(db, id),
  'analytics-rollup': () => rollup(db),
  'retention-cleanup': () => cleanup(db),
};
for (const [name, pattern] of Object.entries({
  'weather-refresh': '0 * * * *',
  'daily-coach': '5,25,45 * * * *',
  'bill-reminder': '10,30,50 * * * *',
  'analytics-rollup': '0 1 * * *',
  'retention-cleanup': '15 * * * *',
})) {
  await queue.upsertJobScheduler(
    name,
    { pattern, tz: 'Asia/Dubai' },
    { name, opts: { removeOnComplete: 50, removeOnFail: 50 } },
  );
}
const worker = new Worker(jobQueue, (job) => tasks[job.name](job.data), { connection, concurrency: 2 });
worker.on('failed', (job) => console.error('Job failed', job?.name, job?.id));
for (const signal of ['SIGTERM', 'SIGINT'] as const)
  process.once(signal, async () => {
    await worker.close();
    await queue.close();
    redis.disconnect();
    await close();
  });
