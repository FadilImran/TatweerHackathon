import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { demoUsername, openDatabase, passwords, seedDemo } from '@riwaq/db';
import { buildApp } from '../src/app';
import { config, localSystem } from '../src/config';
import { cacheControl } from '../src/web';
import { verifyPassword } from '../src/modules/auth/passwords';

const production = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://riwaq:secret@db.example:5432/riwaq',
  SESSION_SECRET: 'x'.repeat(48),
  WEB_ORIGIN: 'https://riwaq.example',
  SMTP_URL: 'smtps://user:pass@smtp.example:465',
  MAIL_FROM: 'Riwaq <codes@riwaq.example>',
} as const;

describe('production configuration', () => {
  test('starts with PostgreSQL, a session secret, HTTPS and SMTP, and no Redis, S3, push or KMS', () => {
    const c = config({ ...production });
    expect(c.REDIS_URL).toBeUndefined();
    expect(c.HOST).toBe('0.0.0.0');
  });
  test.each(['DATABASE_URL', 'SESSION_SECRET', 'SMTP_URL', 'MAIL_FROM'] as const)(
    'refuses to start without %s, and names it',
    (name) => {
      const env: Record<string, string> = { ...production };
      delete env[name];
      expect(() => config(env)).toThrow(name);
    },
  );
  test('refuses a short session secret or an http origin', () => {
    expect(() => config({ ...production, SESSION_SECRET: 'short' })).toThrow();
    expect(() => config({ ...production, WEB_ORIGIN: 'http://riwaq.example' })).toThrow('https://');
  });
  test('binds to loopback outside production unless HOST is set', () => {
    expect(config({}).HOST).toBe('127.0.0.1');
    expect(config({ ...production, HOST: '::' }).HOST).toBe('::');
  });
  test('only the local system clears sessions on start', () => {
    expect(localSystem(config({ NODE_ENV: 'development', LOCAL_SERVICES: 'true' }))).toBe(true);
    expect(localSystem(config({ NODE_ENV: 'development' }))).toBe(false);
    expect(localSystem(config({ ...production, LOCAL_SERVICES: 'true' }))).toBe(false);
  });
});

test('cache headers keep entry files fresh and hashed assets immutable', () => {
  for (const file of ['index.html', 'sw.js', 'manifest.webmanifest', 'registerSW.js'])
    expect(cacheControl(file)).toBe('no-cache');
  expect(cacheControl('assets/index-BXk3a_9Z.js')).toContain('immutable');
  expect(cacheControl('assets/dunes.svg')).not.toContain('immutable');
  expect(cacheControl('models/yolo.onnx')).toBe('public, max-age=2592000');
  expect(cacheControl('ocr/eng.traineddata.gz')).toBe('public, max-age=2592000');
});

describe('the production server', () => {
  let app: Awaited<ReturnType<typeof buildApp>>;
  let close: () => Promise<void>;
  let dist: string;
  beforeAll(async () => {
    dist = await mkdtemp(join(tmpdir(), 'riwaq-dist-'));
    await mkdir(join(dist, 'assets'));
    await writeFile(join(dist, 'index.html'), '<!doctype html><title>Riwaq</title>');
    await writeFile(join(dist, 'sw.js'), '');
    await writeFile(join(dist, 'assets', 'index-BXk3a_9Z.js'), 'export {}');
    const database = await openDatabase();
    close = database.close;
    app = await buildApp(
      { db: database.db, config: config({ ...production, WEB_DIST: dist }) },
      async () => {},
    );
  });
  afterAll(async () => {
    await app?.close();
    await close?.();
    await rm(dist, { recursive: true, force: true });
  });

  test('serves the web app, deep links and hashed assets with the right headers', async () => {
    const home = await app.inject('/');
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain('Riwaq');
    const policy = String(home.headers['content-security-policy']);
    expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval'");
    expect(policy).toContain("frame-ancestors 'none'");
    // The reconstruction worker fetches scanned frames from data: and blob: URLs.
    expect(policy).toMatch(/connect-src 'self' data: blob:/);
    expect(policy).not.toContain('upgrade-insecure-requests');
    // OpenStreetMap's tile servers refuse requests that carry no Referer.
    expect(home.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    const deep = await app.inject('/design');
    expect(deep.statusCode).toBe(200);
    expect(deep.headers['content-type']).toContain('text/html');
    expect(deep.headers['cache-control']).toBe('no-cache');
    expect((await app.inject('/sw.js')).headers['cache-control']).toBe('no-cache');
    const asset = await app.inject('/assets/index-BXk3a_9Z.js');
    expect(asset.statusCode).toBe(200);
    expect(asset.headers['cache-control']).toContain('immutable');
    expect((await app.inject('/assets/missing-AAAAAAAA.js')).statusCode).toBe(404);
  });

  test('keeps the API on JSON with no-store', async () => {
    const health = await app.inject('/v1/health');
    expect(health.json()).toEqual({ ok: true });
    expect(health.headers['cache-control']).toBe('no-store');
    const missing = await app.inject('/v1/nothing');
    expect(missing.statusCode).toBe(404);
    expect(missing.headers['content-type']).toContain('application/json');
  });

  test('does not rate-limit the web app files', async () => {
    for (let i = 0; i < 130; i++)
      expect(
        (await app.inject({ url: '/sw.js', headers: { 'x-forwarded-for': '203.0.113.9' } })).statusCode,
      ).toBe(200);
  });

  test('applies the sign-in limit per visitor behind the proxy', async () => {
    const request = (ip: string) =>
      app.inject({
        method: 'POST',
        url: '/v1/auth/otp',
        headers: { 'x-forwarded-for': ip },
        payload: { email: 'limit@example.com' },
      });
    for (let i = 0; i < 6; i++) expect((await request('203.0.113.1')).statusCode).toBe(200);
    expect((await request('203.0.113.1')).statusCode).toBe(429);
    expect((await request('203.0.113.2')).statusCode).toBe(200);
  });
});

test('fails at startup when the web app is not built', async () => {
  const database = await openDatabase();
  try {
    await expect(
      buildApp({
        db: database.db,
        config: config({ ...production, WEB_DIST: join(tmpdir(), 'riwaq-none') }),
      }),
    ).rejects.toThrow('not built');
  } finally {
    await database.close();
  }
});

test('the demo account signs in with the API and resets its password on each seed', async () => {
  const database = await openDatabase();
  try {
    await seedDemo(database.db, 'first-password');
    await seedDemo(database.db, 'second-password');
    const rows = await database.db.select().from(passwords).where(eq(passwords.username, demoUsername));
    expect(rows).toHaveLength(1);
    expect(await verifyPassword('second-password', rows[0].passwordHash)).toBe(true);
    expect(await verifyPassword('first-password', rows[0].passwordHash)).toBe(false);
    await expect(seedDemo(database.db, 'short')).rejects.toThrow('10 to 128');
  } finally {
    await database.close();
  }
});
