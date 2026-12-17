import { and, asc, desc, eq, exists, inArray } from 'drizzle-orm';
import { conversations, credentials, consents, messages, rooms, seal, unseal } from '@riwaq/db';
import { cities } from '@riwaq/climate';
import { agent, selectProviders, verify, type Credential, type ProviderId } from '@riwaq/ai';
import { cell, chatRequest, providerId, providerSettings } from '@riwaq/shared';
import { z } from 'zod';
import { type Context, type App, role, fail } from '../../lib/context';
import { roomFor } from '../homes';
import { weather } from '../weather';

function envKeys({ config: c }: Context) {
  const keys: Credential[] = [];
  function add(id: ProviderId, key?: string, model?: string) {
    if (key && model) keys.push({ id, key, model });
  }
  add('anthropic', c.ANTHROPIC_API_KEY, c.ANTHROPIC_MODEL);
  add('google', c.GEMINI_API_KEY, c.GEMINI_MODEL);
  add('openai', c.OPENAI_API_KEY, c.OPENAI_MODEL);
  return keys;
}
export function providerRoutes(app: App, ctx: Context) {
  app.get('/chat/providers', async () => {
    const entries = await ctx.db
      .select({ id: credentials.provider, model: credentials.model })
      .from(credentials);
    return [...entries, ...envKeys(ctx).map(({ id, model }) => ({ id, model }))].map((k) => ({
      ...k,
      configured: true,
    }));
  });
}
export function chatRoutes(app: App, ctx: Context) {
  const { config: c, db, redis } = ctx;
  const params = z.object({ provider: providerId });
  for (const test of [false, true])
    app.route({
      method: test ? 'POST' : 'PUT',
      url: '/admin/ai/:provider' + (test ? '/test' : ''),
      schema: { params, body: providerSettings },
      handler: async (req) => {
        role(req, 'admin');
        const { provider } = req.params,
          { model, key } = req.body;
        if (!test && !c.KMS_KEY_ID) fail(503, 'Configure KMS');
        if (!(await verify({ id: provider, model, key }).catch(() => false)))
          fail(422, 'Verification failed');
        if (test) return { verified: true };
        const lastFour = key.slice(-4);
        const row = {
          provider,
          model,
          lastFour,
          createdBy: req.user.id,
          encryptedKey: await seal(c.KMS_KEY_ID, provider, key),
          verifiedAt: new Date(),
        };
        await db
          .insert(credentials)
          .values(row)
          .onConflictDoUpdate({ target: credentials.provider, set: row });
        return { provider, configured: true, lastFour, model };
      },
    });
  app.delete('/admin/ai/:provider', { schema: { params } }, async (req) => {
    role(req, 'admin');
    await db.delete(credentials).where(eq(credentials.provider, req.params.provider));
    return { ok: true };
  });
  const historyFilter = (owner: string) =>
    and(
      eq(conversations.userId, owner),
      exists(
        db.select({ id: messages.id }).from(messages).where(eq(messages.conversationId, conversations.id)),
      ),
    );
  app.get('/chat/history', async (req) => {
    const rows = await db
      .select({ id: conversations.id, provider: conversations.provider, createdAt: conversations.createdAt })
      .from(conversations)
      .where(historyFilter(req.user.id))
      .orderBy(desc(conversations.createdAt))
      .limit(100);
    if (!rows.length) return [];
    const turns = await db
      .select()
      .from(messages)
      .where(
        inArray(
          messages.conversationId,
          rows.map((row) => row.id),
        ),
      )
      .orderBy(asc(messages.createdAt), asc(messages.role));
    return rows.map((row) => ({
      ...row,
      messages: turns
        .filter((turn) => turn.conversationId === row.id)
        .map(({ role, content }) => ({ role, content })),
    }));
  });
  app.post(
    '/chat/history/delete-selected',
    { schema: { body: z.object({ ids: z.array(z.uuid()).min(1).max(100) }) } },
    async (req) => {
      const owned = db
        .select({ id: conversations.id })
        .from(conversations)
        .where(and(eq(conversations.userId, req.user.id), inArray(conversations.id, req.body.ids)));
      await db.delete(messages).where(inArray(messages.conversationId, owned));
      return { ok: true };
    },
  );
  app.delete('/chat/history', async (req) => {
    const owned = db
      .select({ id: conversations.id })
      .from(conversations)
      .where(eq(conversations.userId, req.user.id));
    await db.delete(messages).where(inArray(messages.conversationId, owned));
    return { ok: true };
  });
  app.post(
    '/chat/history/local',
    {
      schema: {
        body: z.object({
          question: z.string().trim().min(1).max(1500),
          answer: z.string().trim().min(1).max(12000),
        }),
      },
    },
    async (req) =>
      db.transaction(async (tx) => {
        const [record] = await tx
          .insert(conversations)
          .values({
            userId: req.user.id,
            provider: 'local',
            model: 'riwaq',
            tokensIn: 0,
            tokensOut: 0,
            latency: 0,
            tools: [],
          })
          .returning();
        await tx.insert(messages).values([
          { conversationId: record.id, role: 'user', content: req.body.question },
          { conversationId: record.id, role: 'assistant', content: req.body.answer },
        ]);
        return { id: record.id };
      }),
  );
  const local = new Map<string, number>();
  app.post(
    '/chat',
    {
      schema: { body: chatRequest },
      config: {
        rateLimit: {
          max: 12,
          timeWindow: '1 minute',
          keyGenerator: (req) => req.user?.id ?? req.ip,
          hook: 'preHandler' as const,
        },
      },
    },
    async (req, reply) => {
      const { message, roomId, history, locale } = req.body;
      const { room, home } = await roomFor(db, req.user.id, roomId);
      const entries = await db.select().from(credentials);
      const keys = await Promise.all(
        entries.map(async (row) => ({
          id: providerId.parse(row.provider),
          model: row.model,
          key: await unseal(c.KMS_KEY_ID, row.provider, row.encryptedKey),
        })),
      );
      const providers = selectProviders([...keys, ...envKeys(ctx)], c.AI_FALLBACK_ORDER, c.AI_PROVIDER);
      if (!providers.length) fail(503, 'Use the on-device advisor');
      const list = await db.select().from(rooms).where(eq(rooms.homeId, home.id)).limit(100);
      const place = cities[home.place];
      const context = {
        room: room.plan,
        home: {
          name: home.name,
          place: home.place,
          settings: home.settings,
          rooms: list.map((r) => ({ ...r, side: r.side ?? undefined })),
        },
        forecast: () => weather(ctx, cell(place.lat, place.lon)),
      };
      const day = new Date().toISOString().slice(0, 10);
      const counter = 'tokens:' + day + ':' + req.user.id;
      const inc = async (n: number) => {
        if (redis) {
          const value = await redis.incrby(counter, n);
          await redis.expire(counter, 90000);
          return value;
        }
        const v = (local.get(counter) ?? 0) + n;
        local.set(counter, v);
        return v;
      };
      const reserve = c.AI_MAX_OUTPUT_TOKENS + Math.ceil(message.length / 2);
      if ((await inc(reserve)) > c.AI_DAILY_TOKEN_BUDGET_PER_USER) {
        await inc(-reserve);
        fail(429, 'Daily limit reached');
      }
      const controller = new AbortController();
      reply.raw.once('close', () => controller.abort());
      reply
        .header('Content-Type', 'text/event-stream; charset=utf-8')
        .header('Cache-Control', 'no-store')
        .header('X-Accel-Buffering', 'no');
      for (const [k, v] of Object.entries(reply.getHeaders())) if (v !== undefined) reply.raw.setHeader(k, v);
      reply.hijack();
      const send = (data: unknown) => reply.raw.write('data: ' + JSON.stringify(data) + '\n\n');
      let spent = 0;
      try {
        for (const [i, p] of providers.entries()) {
          let input = 0,
            output = 0,
            answer = '',
            started = false;
          const used: string[] = [],
            start = Date.now();
          try {
            const question = message.replace(/[\w.+-]+@[\w.-]+|\+?\d[\d ()-]{7,}\d/g, '[removed]');
            for await (const e of agent(
              p,
              (locale === 'ar' ? 'أجب بالعربية. ' : '') + question,
              context,
              c.AI_MAX_OUTPUT_TOKENS,
              controller.signal,
            )) {
              if (e.type === 'usage') {
                input += e.input;
                output += e.output;
                continue;
              }
              if (e.type === 'delta') answer += e.text;
              if (e.type === 'tool') used.push(e.name);
              if (e.type === 'done') continue;
              started = true;
              send(e);
            }
            const [record] = await db
              .insert(conversations)
              .values({
                userId: req.user.id,
                provider: p.id,
                model: p.model,
                tokensIn: input,
                tokensOut: output,
                latency: Date.now() - start,
                tools: used,
              })
              .returning();
            if (history) {
              await db.insert(consents).values({ purpose: 'chat-history', userId: req.user.id });
              await db.insert(messages).values([
                { conversationId: record.id, role: 'user', content: message },
                { conversationId: record.id, role: 'assistant', content: answer },
              ]);
            }
            send({ type: 'done', provider: p.id });
            return;
          } catch (err) {
            const status = (err as { status?: number }).status;
            if (
              started ||
              controller.signal.aborted ||
              !providers[i + 1] ||
              (status && status !== 429 && status !== 408 && status < 500)
            ) {
              send({ type: 'error' });
              return;
            }
          } finally {
            spent += input + output;
          }
        }
      } finally {
        reply.raw.end();
        await inc(spent - reserve);
      }
    },
  );
}
