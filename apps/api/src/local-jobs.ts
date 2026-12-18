import { and, eq, gt } from 'drizzle-orm';
import { reports, type Database } from '@riwaq/db';
import { render } from '@riwaq/worker/reports';
import { cleanup } from '@riwaq/worker/cleanup';
import { describeError } from './lib/errors';

export function startLocalJobs(db: Database) {
  let running: Promise<void> | undefined;
  let stopped = false;
  let requested = false;
  let maintenanceAt = 0;

  function wake() {
    requested = true;
    if (running || stopped) return;
    running = (async () => {
      while (requested && !stopped) {
        requested = false;
        const pending = await db
          .select({ id: reports.id })
          .from(reports)
          .where(and(eq(reports.status, 'queued'), gt(reports.expiresAt, new Date())));
        for (const { id } of pending) {
          if (stopped) break;
          try {
            await render(db, id, true);
          } catch (err) {
            console.error('Report rendering failed.', describeError(err));
            await db.update(reports).set({ status: 'failed' }).where(eq(reports.id, id));
          }
        }
        if (!stopped && Date.now() >= maintenanceAt) {
          maintenanceAt = Date.now() + 60 * 60 * 1000;
          await cleanup(db);
        }
      }
    })()
      .catch((err) => console.error('Background processing failed.', describeError(err)))
      .finally(() => {
        running = undefined;
        if (requested && !stopped) wake();
      });
  }

  const timer = setInterval(wake, 30_000);
  timer.unref();
  wake();
  return {
    wake,
    async close() {
      stopped = true;
      clearInterval(timer);
      await running;
    },
  };
}
