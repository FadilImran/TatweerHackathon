import { createPublicKey, randomBytes, verify } from 'node:crypto';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { devices, homes, meterReadings, schedules } from '@riwaq/db';
import { MeterReading, schedule } from '@riwaq/shared';
import { z } from 'zod';
import type { WebSocket } from 'ws';
import { type App, type Context, id, fail } from '../../lib/context';
import { hash } from '../auth';
import { owned } from '../homes';
const sockets = new Map<string, WebSocket>();
const identity = z.object({
  publicKey: z.string().max(512),
  signature: z.string().max(256),
  code: z.string().max(100).optional(),
});
export function relay(app: App, { db }: Context) {
  app.get('/devices/connect', { websocket: true }, (socket) => {
    const challenge = randomBytes(32).toString('hex');
    let authenticated: string | undefined,
      checking = false;
    const timer = setTimeout(() => socket.close(1008), 10000);
    socket.on('close', () => {
      clearTimeout(timer);
      if (authenticated && sockets.get(authenticated) === socket) sockets.delete(authenticated);
    });
    socket.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (!authenticated) {
          if (checking) throw Error();
          checking = true;
          const { publicKey, signature, code } = identity.parse(msg);
          const key = createPublicKey(publicKey);
          if (
            key.asymmetricKeyType !== 'ed25519' ||
            !verify(null, Buffer.from(challenge), key, Buffer.from(signature, 'base64'))
          )
            throw Error();
          const filter = code
            ? and(
                eq(devices.pairHash, hash(code)),
                isNull(devices.publicKey),
                gt(devices.expiresAt, new Date()),
              )
            : eq(devices.publicKey, publicKey);
          const [device] = await db
            .update(devices)
            .set({ publicKey, pairHash: null, lastSeenAt: new Date() })
            .where(filter)
            .returning();
          if (!device || socket.readyState !== 1) throw Error();
          authenticated = device.id;
          clearTimeout(timer);
          sockets.get(device.id)?.close();
          sockets.set(device.id, socket);
          const [row] = await db.select().from(schedules).where(eq(schedules.deviceId, device.id));
          socket.send(JSON.stringify({ id: device.id, schedule: row?.active ? row.config : null }));
          return;
        }
        const reading = MeterReading.parse(msg);
        await db
          .insert(meterReadings)
          .values({ deviceId: authenticated, readAt: new Date(reading.readAt), kwhTotal: reading.kwhTotal })
          .onConflictDoNothing();
        await db.update(devices).set({ lastSeenAt: new Date() }).where(eq(devices.id, authenticated));
      } catch {
        socket.close(1008);
      }
    });
    socket.send(JSON.stringify({ challenge }));
  });
}
export function deviceRoutes(app: App, { db }: Context) {
  async function get(id: string, userId: string) {
    const [row] = await db
      .select({ id: devices.id, kind: devices.kind, lastSeenAt: devices.lastSeenAt })
      .from(devices)
      .innerJoin(homes, eq(homes.id, devices.homeId))
      .where(and(eq(devices.id, id), eq(homes.ownerId, userId)));
    if (!row) fail(404, 'Device not found');
    return row;
  }
  app.post('/devices/pair', { schema: { body: z.object({ homeId: z.uuid() }) } }, async (req) => {
    const home = await owned(db, req.user.id, req.body.homeId);
    const code = randomBytes(12).toString('hex');
    const [device] = await db
      .insert(devices)
      .values({ homeId: home.id, pairHash: hash(code), expiresAt: new Date(Date.now() + 300000) })
      .returning();
    return { id: device.id, code };
  });
  app.get('/devices/:id', { schema: { params: id } }, async (req) => ({
    ...(await get(req.params.id, req.user.id)),
    connected: sockets.has(req.params.id),
  }));
  app.get('/devices/:id/meters', { schema: { params: id } }, async (req) => {
    await get(req.params.id, req.user.id);
    return db
      .select()
      .from(meterReadings)
      .where(eq(meterReadings.deviceId, req.params.id))
      .orderBy(meterReadings.readAt)
      .limit(1000);
  });
  app.put(
    '/devices/:id/schedule',
    { schema: { params: id, body: z.object({ active: z.boolean(), config: schedule }) } },
    async (req) => {
      const device = await get(req.params.id, req.user.id);
      await db
        .insert(schedules)
        .values({ deviceId: device.id, ...req.body })
        .onConflictDoUpdate({ target: schedules.deviceId, set: req.body });
      const socket = sockets.get(device.id);
      socket?.send(JSON.stringify({ schedule: req.body.active ? req.body.config : null }));
      return { sent: !!socket };
    },
  );
}
