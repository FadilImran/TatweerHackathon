import { eq } from 'drizzle-orm';
import push from 'web-push';
import type { Redis } from 'ioredis';
import { pushSubscriptions as subs, homes, rooms, users, unseal, type Database } from '@riwaq/db';
import { coachTip } from '@riwaq/model';
import { cities } from '@riwaq/climate';
import { forecast } from './weather-refresh';
import { billReminder } from './bill-reminder';
export async function sendNotifications(db: Database, redis: Redis, billing: boolean) {
  const { VAPID_CONTACT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, KMS_KEY_ID } = process.env;
  if (!VAPID_CONTACT || !VAPID_PRIVATE_KEY || !VAPID_PUBLIC_KEY) return;
  push.setVapidDetails(VAPID_CONTACT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  const rows = await db
    .select({ sub: subs, place: homes.place, plan: rooms.plan, locale: users.locale })
    .from(subs)
    .innerJoin(users, eq(users.id, subs.userId))
    .innerJoin(rooms, eq(rooms.id, subs.roomId))
    .innerJoin(homes, eq(homes.id, rooms.homeId));
  for (const { sub, place, plan, locale } of rows) {
    const city = cities[place];
    const now = new Date(Date.now() + city.offset * 3600000);
    const date = now.toISOString().slice(0, 10);
    if (
      now.getUTCHours() !== sub.coachHour ||
      (billing ? sub.lastBill === date || now.getUTCDate() !== sub.billDay : sub.lastCoach === date)
    )
      continue;
    try {
      const subscription = JSON.parse(await unseal(KMS_KEY_ID, sub.userId, sub.encrypted));
      const text = billing
        ? billReminder(locale)
        : coachTip(
            { ...plan, lat: city.lat, lon: city.lon, ar: locale === 'ar' },
            await forecast(redis, place),
          );
      await push.sendNotification(subscription, text, { TTL: 7200, timeout: 10000 });
      await db
        .update(subs)
        .set(billing ? { lastBill: date } : { lastCoach: date })
        .where(eq(subs.id, sub.id));
    } catch (error) {
      if ([404, 410].includes((error as { statusCode: number }).statusCode))
        await db.delete(subs).where(eq(subs.id, sub.id));
      else console.warn('Push unavailable. Will retry at the next scheduled check.');
    }
  }
}
