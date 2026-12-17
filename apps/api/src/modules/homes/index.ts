import { and, desc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import {
  homes,
  rooms,
  scenarios,
  bills,
  consents,
  conversations,
  messages,
  users,
  devices,
  meterReadings,
  scans,
  tariffs,
  schedules,
  reports,
  designProjects,
  pushSubscriptions,
  type Database,
} from '@riwaq/db';
import {
  Home,
  Settings,
  preset,
  roomRecord,
  syncRequest,
  Scenario,
  modelVersion,
  Bill,
  roomFields,
  Room,
} from '@riwaq/shared';
import { cities } from '@riwaq/climate';
import { evaluate, bill } from '@riwaq/model';
import { type App, type Context, id, fail } from '../../lib/context';
import { z } from 'zod';
type Reader = Pick<Database, 'select'>;
export async function owned(db: Reader, owner: string, key: string) {
  const [h] = await db
    .select()
    .from(homes)
    .where(and(eq(homes.id, key), eq(homes.ownerId, owner)));
  if (!h) fail(404, 'Home not found');
  return h;
}
export async function roomFor(db: Reader, owner: string, key: string) {
  const [row] = await db
    .select({ room: rooms, home: homes })
    .from(rooms)
    .innerJoin(homes, eq(homes.id, rooms.homeId))
    .where(and(eq(rooms.id, key), eq(homes.ownerId, owner)));
  if (!row) fail(404, 'Room not found');
  return row;
}
async function snapshot(db: Reader, home: typeof homes.$inferSelect) {
  const list = await db.select().from(rooms).where(eq(rooms.homeId, home.id)).orderBy(rooms.position);
  return {
    id: home.id,
    version: home.version,
    updatedAt: home.updatedAt,
    data: {
      name: home.name,
      settings: home.settings,
      place: home.place,
      workspace: home.workspace ?? undefined,
      rooms: list.map(({ id, plan, base, side }) => ({ id, plan, base, side: side ?? undefined })),
    },
  };
}
const bump = { updatedAt: sql`now()`, version: sql`${homes.version}+1` };
export function homeRoutes(app: App, { db }: Context) {
  app.get('/homes', async (req) =>
    db
      .select({ id: homes.id, name: homes.name, updatedAt: homes.updatedAt })
      .from(homes)
      .where(eq(homes.ownerId, req.user.id))
      .orderBy(desc(homes.updatedAt), homes.id),
  );
  app.post(
    '/homes/delete-selected',
    { schema: { body: z.object({ ids: z.array(z.uuid()).min(1).max(100) }) } },
    async (req) => {
      await db.delete(homes).where(and(eq(homes.ownerId, req.user.id), inArray(homes.id, req.body.ids)));
      return { ok: true };
    },
  );
  app.delete('/homes', async (req) => {
    await db.delete(homes).where(eq(homes.ownerId, req.user.id));
    return { ok: true };
  });
  app.post(
    '/homes',
    { schema: { body: Home } },
    async (req) =>
      (
        await db
          .insert(homes)
          .values({ ...req.body, ownerId: req.user.id })
          .returning()
      )[0],
  );
  app.get('/homes/:id', { schema: { params: id } }, (req) => owned(db, req.user.id, req.params.id));
  app.get('/homes/:id/snapshot', { schema: { params: id } }, async (req) =>
    snapshot(db, await owned(db, req.user.id, req.params.id)),
  );
  app.patch(
    '/homes/:id',
    {
      schema: {
        params: id,
        body: z.object({ name: Home.shape.name, place: preset, settings: Settings }).partial(),
      },
    },
    async (req) => {
      const home = await owned(db, req.user.id, req.params.id);
      return (
        await db
          .update(homes)
          .set({ ...req.body, ...bump })
          .where(eq(homes.id, home.id))
          .returning()
      )[0];
    },
  );
  app.delete('/homes/:id', { schema: { params: id } }, async (req) => {
    const home = await owned(db, req.user.id, req.params.id);
    await db.delete(homes).where(eq(homes.id, home.id));
    return { ok: true };
  });
  app.post('/sync', { schema: { body: syncRequest } }, async (req) =>
    db.transaction(async (tx) => {
      const saved = [],
        conflicts = [];
      for (const item of req.body.changes) {
        const {
          id,
          version,
          data: { rooms: list, ...values },
        } = item;
        const ids = list.map((r) => r.id);
        if (new Set(ids).size !== ids.length) fail(400, 'Duplicate room');
        const [home] =
          version === 0
            ? await tx
                .insert(homes)
                .values({ id, ownerId: req.user.id, ...values })
                .onConflictDoNothing()
                .returning()
            : await tx
                .update(homes)
                .set({ ...values, ...bump })
                .where(and(eq(homes.id, id), eq(homes.ownerId, req.user.id), eq(homes.version, version)))
                .returning();
        if (!home) {
          conflicts.push(await snapshot(tx, await owned(tx, req.user.id, id)));
          continue;
        }
        const existing = await tx.select().from(rooms).where(eq(rooms.homeId, id));
        await tx.delete(rooms).where(and(eq(rooms.homeId, id), notInArray(rooms.id, ids)));
        for (const [position, r] of list.entries()) {
          const row = { ...r, side: r.side ?? null, position, homeId: id };
          if (existing.some((old) => old.id === r.id))
            await tx
              .update(rooms)
              .set(row)
              .where(and(eq(rooms.homeId, id), eq(rooms.id, r.id)));
          else await tx.insert(rooms).values(row);
        }
        if (version === 0) await tx.insert(consents).values({ userId: req.user.id, purpose: 'sync' });
        saved.push(await snapshot(tx, home));
      }
      return { saved, conflicts };
    }),
  );
  app.get('/homes/:id/rooms', { schema: { params: id } }, async (req) => {
    const h = await owned(db, req.user.id, req.params.id);
    return db.select().from(rooms).where(eq(rooms.homeId, h.id)).orderBy(rooms.position);
  });
  const createRoom = roomRecord.omit({ id: true });
  app.post('/homes/:id/rooms', { schema: { params: id, body: createRoom } }, async (req) =>
    db.transaction(async (tx) => {
      const h = await owned(tx, req.user.id, req.params.id);
      await tx.update(homes).set(bump).where(eq(homes.id, h.id));
      return (
        await tx
          .insert(rooms)
          .values({ ...req.body, homeId: h.id })
          .returning()
      )[0];
    }),
  );
  for (const method of ['PATCH', 'DELETE'] as const) {
    app.route({
      method,
      url: '/homes/:id/rooms/:child',
      schema: {
        params: id.extend({ child: z.uuid() }),
        ...(method === 'PATCH' ? { body: createRoom.partial() } : {}),
      },
      handler: async (req) =>
        db.transaction(async (tx) => {
          const h = await owned(tx, req.user.id, req.params.id);
          await tx.update(homes).set(bump).where(eq(homes.id, h.id));
          const filter = and(eq(rooms.homeId, h.id), eq(rooms.id, req.params.child));
          const [result] =
            method === 'DELETE'
              ? await tx.delete(rooms).where(filter).returning()
              : await tx.update(rooms).set(createRoom.partial().parse(req.body)).where(filter).returning();
          return result ?? fail(404, 'Room not found');
        }),
    });
  }
  app.get('/rooms/:id/scenarios', { schema: { params: id } }, async (req) => {
    const { room } = await roomFor(db, req.user.id, req.params.id);
    return db.select().from(scenarios).where(eq(scenarios.roomId, room.id));
  });
  app.post('/rooms/:id/scenarios', { schema: { params: id, body: Scenario } }, async (req) => {
    const { room } = await roomFor(db, req.user.id, req.params.id);
    return (
      await db
        .insert(scenarios)
        .values({ ...req.body, roomId: room.id, modelVersion })
        .returning()
    )[0];
  });
  const child = id.extend({ child: z.uuid() });
  app.patch(
    '/rooms/:id/scenarios/:child',
    { schema: { params: child, body: Scenario.partial() } },
    async (req) => {
      const { room } = await roomFor(db, req.user.id, req.params.id);
      return (
        (
          await db
            .update(scenarios)
            .set({ ...req.body, results: null, modelVersion })
            .where(and(eq(scenarios.id, req.params.child), eq(scenarios.roomId, room.id)))
            .returning()
        )[0] ?? fail(404, 'Scenario not found')
      );
    },
  );
  app.delete('/rooms/:id/scenarios/:child', { schema: { params: child } }, async (req) => {
    const { room } = await roomFor(db, req.user.id, req.params.id);
    await db.delete(scenarios).where(and(eq(scenarios.id, req.params.child), eq(scenarios.roomId, room.id)));
    return { ok: true };
  });
  app.post('/rooms/:id/simulate', { schema: { params: id, body: roomFields.partial() } }, async (req) => {
    const { room, home } = await roomFor(db, req.user.id, req.params.id);
    const s = evaluate(Room.parse({ ...room.plan, ...req.body }), cities[home.place]);
    return {
      modelVersion,
      kwh: s.energy,
      litres: s.litres,
      peakWatts: s.peak,
      amountAed: bill(s, home.settings),
      co2Kg: s.energy * (home.settings.carbon ?? 0.3),
      months: s.months,
    };
  });
  app.get('/homes/:id/bills', { schema: { params: id } }, async (req) => {
    const h = await owned(db, req.user.id, req.params.id);
    return db.select().from(bills).where(eq(bills.homeId, h.id)).orderBy(bills.periodStart);
  });
  app.post('/homes/:id/bills', { schema: { params: id, body: Bill } }, async (req) => {
    const h = await owned(db, req.user.id, req.params.id);
    return (
      await db
        .insert(bills)
        .values({ ...req.body, homeId: h.id })
        .returning()
    )[0];
  });
  app.get('/homes/:id/savings', { schema: { params: id } }, async (req) => {
    const h = await owned(db, req.user.id, req.params.id);
    const rows = await db.select().from(bills).where(eq(bills.homeId, h.id)).orderBy(bills.periodStart);
    return rows.flatMap((row) => {
      const previous = rows.find(
        (r) => r.periodStart === String(Number(row.periodStart.slice(0, 4)) - 1) + row.periodStart.slice(4),
      );
      return previous
        ? [
            {
              period: row.periodStart,
              kwh: previous.kwh - row.kwh,
              amountAed: previous.amountAed - row.amountAed,
            },
          ]
        : [];
    });
  });
  app.get('/tariffs', async () => db.select().from(tariffs));
  app.get('/account/export', async (req) => {
    const user = req.user;
    const mine = db.select({ id: homes.id }).from(homes).where(eq(homes.ownerId, user.id));
    const roomIds = db.select({ id: rooms.id }).from(rooms).where(inArray(rooms.homeId, mine));
    const deviceIds = db.select({ id: devices.id }).from(devices).where(inArray(devices.homeId, mine));
    const chats = db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.userId, user.id));
    return {
      user,
      devices: await db
        .select({
          id: devices.id,
          homeId: devices.homeId,
          kind: devices.kind,
          lastSeenAt: devices.lastSeenAt,
        })
        .from(devices)
        .where(inArray(devices.id, deviceIds)),
      schedules: await db.select().from(schedules).where(inArray(schedules.deviceId, deviceIds)),
      reports: await db
        .select({
          id: reports.id,
          homeId: reports.homeId,
          status: reports.status,
          expiresAt: reports.expiresAt,
        })
        .from(reports)
        .where(inArray(reports.homeId, mine)),
      projects: await db.select().from(designProjects).where(eq(designProjects.ownerId, user.id)),
      subscriptions: await db
        .select({
          roomId: pushSubscriptions.roomId,
          coachHour: pushSubscriptions.coachHour,
          billDay: pushSubscriptions.billDay,
        })
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, user.id)),
      usage: await db.select().from(conversations).where(eq(conversations.userId, user.id)),
      homes: await db.select().from(homes).where(inArray(homes.id, mine)),
      rooms: await db.select().from(rooms).where(inArray(rooms.id, roomIds)),
      scenarios: await db.select().from(scenarios).where(inArray(scenarios.roomId, roomIds)),
      bills: await db.select().from(bills).where(inArray(bills.homeId, mine)),
      meters: await db.select().from(meterReadings).where(inArray(meterReadings.deviceId, deviceIds)),
      scans: await db.select().from(scans).where(inArray(scans.roomId, roomIds)),
      messages: await db.select().from(messages).where(inArray(messages.conversationId, chats)),
      consents: await db.select().from(consents).where(eq(consents.userId, user.id)),
    };
  });
  app.delete('/account', async (req, reply) => {
    await db.delete(users).where(eq(users.id, req.user.id));
    reply.clearCookie('riwaq', { path: '/' });
    return { ok: true };
  });
}
