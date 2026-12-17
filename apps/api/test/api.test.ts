import { afterAll, beforeAll, expect, test } from 'vitest';
import { openDatabase } from '@riwaq/db';
import { baseRoom, evaluate } from '@riwaq/model';
import { cities } from '@riwaq/climate';
import { buildApp } from '../src/app';
import { config } from '../src/config';
import { generateKeyPairSync, sign } from 'node:crypto';
import { once } from 'node:events';

let app: Awaited<ReturnType<typeof buildApp>>;
let close: () => Promise<void>;
let otp: string;
let alice: string, bob: string;
const roomId = crypto.randomUUID(),
  id = crypto.randomUUID();
const plan = baseRoom();
const data = {
  name: 'My home',
  place: 'liwa',
  settings: { tariff: 0.27 },
  rooms: [{ id: roomId, plan, base: plan, image: 'private' }],
};
const sync = (cookie: string, version: number) =>
  app.inject({
    url: '/v1/sync',
    method: 'POST',
    headers: { cookie },
    payload: { changes: [{ id, version, data }] },
  });
async function login(email: string) {
  const r = await app.inject({ method: 'POST', url: '/v1/auth/otp', payload: { email } });
  expect(r.statusCode).toBe(200);
  const verify = () => app.inject({ method: 'POST', url: '/v1/auth/verify', payload: { email, code: otp } });
  const response = await verify();
  expect(response.statusCode).toBe(200);
  expect((await verify()).statusCode).toBe(401);
  return 'riwaq=' + response.cookies[0].value;
}
beforeAll(async () => {
  const database = await openDatabase(process.env.TEST_DATABASE_URL);
  close = database.close;
  app = await buildApp({ db: database.db, config: config({ NODE_ENV: 'test' }) }, async (_, code) => {
    otp = code;
  });
  alice = await login('alice@example.com');
  bob = await login('bob@example.com');
});
afterAll(async () => {
  await app?.close();
  await close?.();
});
test('guest access and administrator boundaries', async () => {
  expect((await app.inject('/v1/homes')).statusCode).toBe(401);
  expect((await app.inject({ url: '/v1/analytics/regions', headers: { cookie: bob } })).statusCode).toBe(403);
  expect(
    (await app.inject({ url: '/v1/admin/ai/google', method: 'DELETE', headers: { cookie: bob } })).statusCode,
  ).toBe(403);
  expect((await app.inject('/v1/chat/providers')).json()).toEqual([]);
  expect(
    (
      await app.inject({
        url: '/v1/auth/otp',
        method: 'POST',
        headers: { origin: 'https://other.example' },
        payload: { email: 'a@example.com' },
      })
    ).statusCode,
  ).toBe(403);
});
test('transactional room sync rejects stale edits and strips private fields', async () => {
  const response = await sync(alice, 0);
  expect(response.statusCode, response.body).toBe(200);
  expect(response.body).not.toContain('private');
  expect(response.json().saved[0].version).toBe(1);
  expect((await sync(alice, 1)).json().saved[0].version).toBe(2);
  expect((await sync(alice, 1)).json().conflicts[0].version).toBe(2);
  expect((await sync(bob, 2)).statusCode).toBe(404);
  expect(
    (await app.inject({ url: '/v1/homes/' + id + '/snapshot', headers: { cookie: bob } })).statusCode,
  ).toBe(404);
  const second = await login('alice@example.com');
  const copy = await app.inject({ url: '/v1/homes/' + id + '/snapshot', headers: { cookie: second } });
  expect(copy.json().data.rooms[0].plan).toEqual(plan);
});
test('server simulation matches the browser, enforces ownership and validates changes', async () => {
  const simulate = (cookie: string, payload: object) =>
    app.inject({ url: '/v1/rooms/' + roomId + '/simulate', method: 'POST', headers: { cookie }, payload });
  expect((await simulate(alice, { shade: true })).json().kwh).toBe(
    evaluate({ ...plan, shade: true }, cities.liwa).energy,
  );
  expect((await simulate(bob, {})).statusCode).toBe(404);
  expect((await simulate(alice, { temp: 100 })).statusCode).toBe(400);
  const post = (url: string, payload: object) =>
    app.inject({ url: '/v1/' + url, method: 'POST', headers: { cookie: alice }, payload });
  expect((await post('chat', { message: 'hello', roomId })).statusCode).toBe(503);
  expect((await post('scans/upload-url', { roomId, consent: false })).statusCode).toBe(400);
  for (const year of [2024, 2025])
    expect(
      (
        await post('homes/' + id + '/bills', {
          source: 'manual',
          periodStart: year + '-06-01',
          periodEnd: year + '-06-30',
          kwh: year === 2024 ? 500 : 400,
          amountAed: 150,
        })
      ).statusCode,
    ).toBe(200);
  expect(
    (await app.inject({ url: '/v1/homes/' + id + '/savings', headers: { cookie: alice } })).json()[0].kwh,
  ).toBe(100);
});
test('outbound relay pairs using a signed challenge, sends schedules and rejects replay', async () => {
  const pair = await app.inject({
    url: '/v1/devices/pair',
    method: 'POST',
    headers: { cookie: alice },
    payload: { homeId: id },
  });
  const { id: device, code } = pair.json();
  const keys = generateKeyPairSync('ed25519');
  let first: Promise<unknown[]>;
  const socket = await app.injectWS(
    '/v1/devices/connect',
    {},
    {
      onInit: (ws) => {
        first = once(ws, 'message');
      },
    },
  );
  const read = async () => JSON.parse((await once(socket, 'message'))[0].toString());
  try {
    const { challenge } = JSON.parse(String((await first!)[0]));
    socket.send(
      JSON.stringify({
        code,
        publicKey: keys.publicKey.export({ type: 'spki', format: 'pem' }),
        signature: sign(null, Buffer.from(challenge), keys.privateKey).toString('base64'),
      }),
    );
    expect((await read()).id).toBe(device);
    const pending = read();
    const response = await app.inject({
      url: '/v1/devices/' + device + '/schedule',
      method: 'PUT',
      headers: { cookie: alice },
      payload: { active: true, config: { start: 9, end: 22, offset: 4, temp: 24, precool: false } },
    });
    expect(response.json().sent).toBeTruthy();
    expect((await pending).schedule.temp).toBe(24);
    const other = await app.injectWS(
      '/v1/devices/connect',
      {},
      {
        onInit: (ws) => {
          first = once(ws, 'message');
        },
      },
    );
    const nonce = JSON.parse(String((await first!)[0])).challenge;
    other.send(
      JSON.stringify({
        code,
        publicKey: keys.publicKey.export({ type: 'spki', format: 'pem' }),
        signature: sign(null, Buffer.from(nonce), keys.privateKey).toString('base64'),
      }),
    );
    expect((await once(other, 'close'))[0]).toBe(1008);
  } finally {
    socket.terminate();
  }
}, 8000);
test('data export and account removal invalidate every session', async () => {
  const headers = { cookie: alice };
  const data = await app.inject({ url: '/v1/account/export', headers });
  expect(data.json().homes).toHaveLength(1);
  expect((await app.inject({ url: '/v1/account', method: 'DELETE', headers })).statusCode).toBe(200);
  expect((await app.inject({ url: '/v1/homes', headers })).statusCode).toBe(401);
});
