import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { and, desc, eq, gt, gte } from 'drizzle-orm';
import { analytics, consents, pushSubscriptions, reports, scans, seal, users } from '@riwaq/db';
import { hour } from '@riwaq/shared';
import { z } from 'zod';
import { role, fail, id, type App, type Context } from '../../lib/context';
import { roomFor, owned } from '../homes';
const destination = z.url().refine((value) => {
  const u = new URL(value);
  return (
    u.protocol === 'https:' &&
    !u.port &&
    !u.username &&
    !u.password &&
    ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com', 'wns.windows.com'].some(
      (host) => u.hostname === host || u.hostname.endsWith('.' + host),
    )
  );
});
export function services(app: App, { db, queue, config: c, localJobs }: Context) {
  const bucket = c.S3_BUCKET;
  const storage = () => {
    if (!bucket) fail(503, 'Configure object storage');
    return new S3Client({
      endpoint: c.S3_ENDPOINT,
      forcePathStyle: !!c.S3_ENDPOINT,
      requestChecksumCalculation: 'WHEN_REQUIRED',
    });
  };
  const upload = z.object({
    roomId: z.uuid(),
    consent: z.literal(true),
    contentType: z.enum(['image/jpeg', 'image/png', 'video/mp4', 'video/webm']),
    bytes: z
      .int()
      .positive()
      .max(50 * 1024 * 1024),
    frameCount: z.int().min(1).max(36),
  });
  app.post('/scans/upload-url', { schema: { body: upload } }, async (req) => {
    const { roomId, contentType, bytes, frameCount } = req.body;
    await roomFor(db, req.user.id, roomId);
    const storageKey = 'scans/' + crypto.randomUUID();
    const url = await getSignedUrl(
      storage(),
      new PutObjectCommand({
        Bucket: bucket,
        Key: storageKey,
        ContentLength: bytes,
        ContentType: contentType,
      }),
      { expiresIn: 180, signableHeaders: new Set(['content-type', 'content-length']) },
    );
    const [result] = await db
      .insert(scans)
      .values({ roomId, storageKey, frameCount, expiresAt: new Date(Date.now() + 86400000 * 30) })
      .returning();
    await db.insert(consents).values({ userId: req.user.id, purpose: 'scan:' + result.id });
    return { url, id: result.id };
  });
  app.delete('/scans/:id', { schema: { params: id } }, async (req) => {
    const [row] = await db.select().from(scans).where(eq(scans.id, req.params.id));
    if (!row) fail(404, 'Not found');
    await roomFor(db, req.user.id, row.roomId);
    await storage().send(new DeleteObjectCommand({ Bucket: bucket, Key: row.storageKey }));
    await db.delete(scans).where(eq(scans.id, row.id));
    await db
      .update(consents)
      .set({ withdrawnAt: new Date() })
      .where(eq(consents.purpose, 'scan:' + row.id));
    return { ok: true };
  });
  if (localJobs) app.get('/local/services', async () => ({ testNotification: true }));
  app.get('/push/key', async () => ({ key: c.VAPID_PUBLIC_KEY ?? fail(503, 'Push unavailable') }));
  app.post(
    '/push/subscribe',
    {
      schema: {
        body: z.object({
          roomId: z.uuid(),
          locale: z.enum(['en', 'ar']),
          coachHour: hour,
          billDay: z.int().min(1).max(28).optional(),
          subscription: z.object({
            endpoint: destination,
            keys: z.object({ p256dh: z.string().min(16).max(200), auth: z.string().min(8).max(200) }),
          }),
        }),
      },
    },
    async (req) => {
      const { roomId, subscription, coachHour, locale, billDay } = req.body;
      await roomFor(db, req.user.id, roomId);
      if (!queue || !c.VAPID_PUBLIC_KEY || !c.KMS_KEY_ID) fail(503, 'Push unavailable');
      const data = {
        roomId,
        userId: req.user.id,
        encrypted: await seal(c.KMS_KEY_ID, req.user.id, JSON.stringify(subscription)),
        coachHour,
        billDay: billDay ?? null,
      };
      await db
        .insert(pushSubscriptions)
        .values(data)
        .onConflictDoUpdate({ target: pushSubscriptions.userId, set: data });
      await db.update(users).set({ locale }).where(eq(users.id, req.user.id));
      await db.insert(consents).values({ userId: req.user.id, purpose: 'push' });
      return { ok: true };
    },
  );
  app.delete('/push/subscribe', async (req) => {
    await db.delete(pushSubscriptions).where(eq(pushSubscriptions.userId, req.user.id));
    await db
      .update(consents)
      .set({ withdrawnAt: new Date() })
      .where(and(eq(consents.userId, req.user.id), eq(consents.purpose, 'push')));
    return { ok: true };
  });
  app.post('/reports', { schema: { body: z.object({ homeId: z.uuid() }) } }, async (req) => {
    const home = await owned(db, req.user.id, req.body.homeId);
    if ((!queue || !bucket) && !localJobs) fail(503, 'Reports unavailable');
    const [row] = await db
      .insert(reports)
      .values({ homeId: home.id, expiresAt: new Date(Date.now() + 86400000) })
      .returning();
    if (queue)
      await queue.add(
        'report-render',
        { id: row.id },
        { attempts: 3, backoff: { type: 'exponential', delay: 3000 }, removeOnComplete: true },
      );
    localJobs?.wake();
    return { id: row.id };
  });
  app.get('/reports/:id/download', { schema: { params: id } }, async (req, reply) => {
    const [row] = await db
      .select()
      .from(reports)
      .where(and(eq(reports.id, req.params.id), gt(reports.expiresAt, new Date())));
    if (!row?.content) fail(404, 'Report not found');
    await owned(db, req.user.id, row.homeId);
    return reply
      .type('application/pdf')
      .header('Content-Disposition', 'attachment; filename="riwaq-report.pdf"')
      .send(Buffer.from(row.content, 'base64'));
  });
  app.get('/reports/:id', { schema: { params: id } }, async (req) => {
    const [row] = await db
      .select()
      .from(reports)
      .where(and(eq(reports.id, req.params.id), gt(reports.expiresAt, new Date())));
    if (!row) fail(404, 'Not found');
    await owned(db, req.user.id, row.homeId);
    return {
      status: row.status,
      url: row.content
        ? '/v1/reports/' + row.id + '/download'
        : row.storageKey
          ? await getSignedUrl(storage(), new GetObjectCommand({ Key: row.storageKey, Bucket: bucket }), {
              expiresIn: 180,
            })
          : undefined,
    };
  });
  app.get('/analytics/regions', async (req) => {
    role(req, 'analyst', 'admin');
    return db
      .select()
      .from(analytics)
      .where(gte(analytics.homes, 5))
      .orderBy(desc(analytics.period))
      .limit(500);
  });
}
