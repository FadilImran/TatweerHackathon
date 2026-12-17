import { expect, test, vi } from 'vitest';
import { openDatabase, users, rooms, homes, sessions, conversations, messages } from '@riwaq/db';
import { baseRoom } from '@riwaq/model';
import { buildApp } from '../src/app';
import { config } from '../src/config';
import { hash } from '../src/modules/auth';
import { OpenAIProvider } from '../../../packages/ai/src/providers/openai';
import { GeminiProvider } from '../../../packages/ai/src/providers/gemini';
import type { ChatArgs, ChatEvent } from '@riwaq/ai';

test('SSE retries a provider outage, runs a tool and stores usage without chat text', async () => {
  const primary = vi.spyOn(OpenAIProvider.prototype, 'stream').mockImplementation(() => {
    throw Object.assign(Error('unavailable'), { status: 503 });
  });
  const secondary = vi.spyOn(GeminiProvider.prototype, 'stream').mockImplementation(async function* (
    args: ChatArgs,
  ): AsyncGenerator<ChatEvent> {
    yield { type: 'usage', input: 50, output: 20 };
    const result = args.messages.find((m) => m.role === 'tool');
    if (!result)
      yield { type: 'call', call: { name: 'simulate_room', id: '1', input: { changes: { shade: true } } } };
    else yield { type: 'delta', text: 'Estimated kWh ' + JSON.parse(result.content).plan.kwh };
  });
  const { db, close } = await openDatabase();
  const app = await buildApp({
    db,
    config: config({
      NODE_ENV: 'test',
      OPENAI_API_KEY: 'dummy',
      OPENAI_MODEL: 'stub',
      GEMINI_API_KEY: 'dummy',
      GEMINI_MODEL: 'stub',
      AI_DAILY_TOKEN_BUDGET_PER_USER: '1600',
    }),
  });
  try {
    const [user] = await db.insert(users).values({ email: 'test@example.com' }).returning();
    await db
      .insert(sessions)
      .values({ hash: hash('valid'), userId: user.id, expiresAt: new Date(Date.now() + 60000) });
    const [home] = await db
      .insert(homes)
      .values({ ownerId: user.id, name: 'Private', place: 'liwa', settings: { tariff: 0.27 } })
      .returning();
    const plan = baseRoom('Hidden name');
    const [room] = await db.insert(rooms).values({ homeId: home.id, base: plan, plan }).returning();
    const request = () =>
      app.inject({
        url: '/v1/chat',
        method: 'POST',
        cookies: { riwaq: 'valid' },
        payload: { roomId: room.id, message: 'Add shade' },
      });
    const result = await request();
    expect(result.headers['content-type']).toContain('text/event-stream');
    expect(result.body).toContain('"type":"tool"');
    expect(result.body).toContain('"provider":"google"');
    expect(result.body).toContain('Estimated kWh');
    expect(result.body).not.toMatch(/Hidden name|Private|dummy/);
    expect(primary).toHaveBeenCalledOnce();
    expect(secondary).toHaveBeenCalledTimes(2);
    expect(await db.select().from(messages)).toHaveLength(0);
    expect((await db.select().from(conversations))[0]).toMatchObject({ tokensIn: 100, tokensOut: 40 });
    expect((await request()).statusCode).toBe(429);
  } finally {
    vi.restoreAllMocks();
    await app.close();
    await close();
  }
});
