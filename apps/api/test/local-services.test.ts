import { once } from 'node:events';
import { createServer } from 'node:net';
import { expect, test } from 'vitest';
import { config } from '../src/config';
import { buildApp } from '../src/app';
import { startLocalJobs } from '../src/local-jobs';
import { openDatabase } from '@riwaq/db';
import { baseRoom } from '@riwaq/model';

test('the configured SMTP transport delivers a usable email code', async () => {
  let mail = '';
  const smtp = createServer((connection) => {
    connection.write('220 localhost test SMTP\r\n');
    let buffer = '';
    let receiving = false;
    connection.on('data', (bytes) => {
      buffer += bytes.toString();
      let i = buffer.indexOf('\r\n');
      while (i !== -1) {
        const line = buffer.slice(0, i);
        buffer = buffer.slice(i + 2);
        if (receiving && line === '.') {
          receiving = false;
          connection.write('250 accepted\r\n');
        } else if (receiving) mail += line + '\n';
        else if (line === 'DATA') {
          receiving = true;
          connection.write('354 send mail\r\n');
        } else if (line === 'QUIT') connection.end('221 bye\r\n');
        else connection.write('250 localhost\r\n');
        i = buffer.indexOf('\r\n');
      }
    });
  });
  smtp.listen(0, '127.0.0.1');
  await once(smtp, 'listening');
  const address = smtp.address();
  if (!address || typeof address === 'string') throw Error('Expected a TCP SMTP fixture');
  const database = await openDatabase();
  const app = await buildApp({
    db: database.db,
    config: config({
      NODE_ENV: 'test',
      SMTP_URL: 'smtp://127.0.0.1:' + address.port,
      MAIL_FROM: 'riwaq@example.test',
    }),
  });
  try {
    const email = 'resident@example.test';
    const sent = await app.inject({ method: 'POST', url: '/v1/auth/otp', payload: { email } });
    expect(sent.statusCode).toBe(200);
    expect(mail).toContain('To: ' + email);
    const code = /code is (\d{6})/.exec(mail)?.[1];
    const verify = await app.inject({ method: 'POST', url: '/v1/auth/verify', payload: { email, code } });
    expect(verify.statusCode).toBe(200);
    expect(verify.cookies[0].name).toBe('riwaq');
    expect(verify.json().name).toBe(email);
    const headers = { cookie: 'riwaq=' + verify.cookies[0].value };
    const me = await app.inject({ url: '/v1/auth/me', headers });
    expect(me.json().name).toBe(email);
    expect(me.json()).toMatchObject({ email, username: null, displayName: null, authProvider: 'otp' });
    const edit = (displayName: unknown, cookie = headers.cookie) =>
      app.inject({ method: 'PATCH', url: '/v1/auth/me', headers: { cookie }, payload: { displayName } });
    const renamed = await edit('  Fadil Imran  ');
    expect(renamed.statusCode).toBe(200);
    expect(renamed.json()).toMatchObject({ name: 'Fadil Imran', displayName: 'Fadil Imran', email });
    expect((await app.inject({ url: '/v1/auth/me', headers })).json().name).toBe('Fadil Imran');
    expect((await edit('x'.repeat(41))).statusCode).toBe(400);
    expect((await edit('bad\u0000name')).statusCode).toBe(400);
    expect((await edit('Fadil', 'riwaq=missing')).statusCode).toBe(401);
    const cleared = await edit('');
    expect(cleared.json()).toMatchObject({ name: email, displayName: null });
  } finally {
    await app.close();
    await database.close();
    smtp.close();
  }
});

test('local jobs create an owner-only PDF without Redis or S3', async () => {
  const database = await openDatabase();
  const jobs = startLocalJobs(database.db);
  const app = await buildApp({ db: database.db, config: config({ NODE_ENV: 'test' }), localJobs: jobs });
  try {
    const account = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { username: 'report_test', password: 'example-password' },
    });
    expect(account.statusCode).toBe(200);
    expect(account.json().name).toBe('report_test');
    const headers = { cookie: 'riwaq=' + account.cookies[0].value };
    expect((await app.inject({ url: '/v1/auth/me', headers })).json().name).toBe('report_test');
    const homeId = crypto.randomUUID();
    const room = baseRoom();
    const saved = await app.inject({
      method: 'POST',
      url: '/v1/sync',
      headers,
      payload: {
        changes: [
          {
            id: homeId,
            version: 0,
            data: {
              name: 'Home',
              place: 'liwa',
              settings: { tariff: 0.27 },
              rooms: [{ id: crypto.randomUUID(), base: room, plan: room }],
            },
          },
        ],
      },
    });
    expect(saved.statusCode).toBe(200);
    const report = await app.inject({ method: 'POST', url: '/v1/reports', headers, payload: { homeId } });
    expect(report.statusCode).toBe(200);
    const id = report.json().id;
    await expect
      .poll(async () => {
        const response = await app.inject({ url: '/v1/reports/' + id, headers });
        return response.json().status;
      })
      .toBe('ready');
    const url = '/v1/reports/' + id + '/download';
    const pdf = await app.inject({ url, headers });
    expect(pdf.headers['content-type']).toContain('application/pdf');
    expect(pdf.rawPayload.subarray(0, 4).toString()).toBe('%PDF');
    expect((await app.inject(url)).statusCode).toBe(401);
  } finally {
    await app.close();
    await jobs.close();
    await database.close();
  }
});

test('history and project deletion only affect the signed-in owner', async () => {
  const { db, close } = await openDatabase();
  const app = await buildApp({ db, config: config({ NODE_ENV: 'test' }) });
  try {
    async function register(username: string) {
      const response = await app.inject({
        method: 'POST',
        url: '/v1/auth/register',
        payload: { username, password: 'local-test-password' },
      });
      expect(response.statusCode).toBe(200);
      return { cookie: 'riwaq=' + response.cookies[0].value };
    }
    const owner = await register('account_owner');
    const other = await register('account_other');
    const home = await app.inject({
      method: 'POST',
      url: '/v1/homes',
      headers: owner,
      payload: { name: 'Saved home' },
    });
    const chat = await app.inject({
      method: 'POST',
      url: '/v1/chat/history/local',
      headers: owner,
      payload: { question: 'Question', answer: 'Answer' },
    });
    for (const [url, id] of [
      ['/v1/homes/delete-selected', home.json().id],
      ['/v1/chat/history/delete-selected', chat.json().id],
    ]) {
      await app.inject({ method: 'POST', url, headers: other, payload: { ids: [id] } });
    }
    for (const url of ['/v1/homes', '/v1/chat/history']) {
      expect((await app.inject({ url, headers: owner })).json()).toHaveLength(1);
      expect((await app.inject({ url, headers: other })).json()).toHaveLength(0);
      expect((await app.inject({ method: 'DELETE', url, headers: owner })).statusCode).toBe(200);
      expect((await app.inject({ url, headers: owner })).json()).toHaveLength(0);
    }
  } finally {
    await app.close();
    await close();
  }
});
