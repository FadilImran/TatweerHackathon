import { afterAll, beforeAll, expect, test } from 'vitest';
import { openDatabase } from '@riwaq/db';
import { buildApp } from '../src/app';
import { config } from '../src/config';

let app: Awaited<ReturnType<typeof buildApp>>;
let close: () => Promise<void>;
const sent = new Map<string, string>();

// Each request comes from its own address, so the sign-in rate limit (6 per 10 minutes) does not interfere.
let visitor = 0;
const post = (url: string, payload: unknown, cookie?: string) =>
  app.inject({
    method: 'POST',
    url,
    payload,
    headers: cookie ? { cookie } : {},
    remoteAddress: '198.51.100.' + (++visitor % 250),
  });
const session = (response: Awaited<ReturnType<typeof post>>) => 'riwaq=' + response.cookies[0].value;
const register = async (username: string) =>
  session(await post('/v1/auth/register', { username, password: 'long-password-1' }));
async function emailSignIn(email: string) {
  await post('/v1/auth/otp', { email });
  return post('/v1/auth/verify', { email, code: sent.get(email) });
}

beforeAll(async () => {
  const database = await openDatabase();
  close = database.close;
  app = await buildApp({ db: database.db, config: config({ NODE_ENV: 'test' }) }, async (email, code) => {
    sent.set(email, code);
  });
});
afterAll(async () => {
  await app?.close();
  await close?.();
});

test('a password account adds an email, then signs in to the same account with an email code', async () => {
  const cookie = await register('link_one');
  expect((await post('/v1/account/email/code', { email: 'one@example.com' }, cookie)).json()).toEqual({
    sent: true,
  });
  const wrong = await post('/v1/account/email', { email: 'one@example.com', code: '000000' }, cookie);
  expect(wrong.statusCode).toBe(401);
  const linked = await post(
    '/v1/account/email',
    { email: 'one@example.com', code: sent.get('one@example.com') },
    cookie,
  );
  expect(linked.statusCode).toBe(200);
  expect(linked.json()).toMatchObject({ username: 'link_one', email: 'one@example.com' });
  const signIn = await emailSignIn('one@example.com');
  expect(signIn.json()).toMatchObject({ id: linked.json().id, username: 'link_one' });
  // An account with an email cannot add another.
  expect((await post('/v1/account/email/code', { email: 'other@example.com' }, cookie)).statusCode).toBe(409);
});

test('an email account sets a username and password, then signs in to the same account with them', async () => {
  const first = await emailSignIn('two@example.com');
  const cookie = session(first);
  const saved = await post(
    '/v1/account/password',
    { username: 'link_two', password: 'long-password-2' },
    cookie,
  );
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toMatchObject({ id: first.json().id, username: 'link_two', email: 'two@example.com' });
  const signIn = await post('/v1/auth/password', { username: 'link_two', password: 'long-password-2' });
  expect(signIn.json()).toMatchObject({ id: first.json().id, email: 'two@example.com' });
  // A second password is refused.
  const again = await post(
    '/v1/account/password',
    { username: 'link_two_b', password: 'long-password-2' },
    cookie,
  );
  expect(again.statusCode).toBe(409);
});

test('refuses an email or username that belongs to another account, without merging', async () => {
  await emailSignIn('taken@example.com');
  await register('taken_name');
  const cookie = await register('link_three');
  expect((await post('/v1/account/email/code', { email: 'taken@example.com' }, cookie)).statusCode).toBe(409);
  const email = session(await emailSignIn('three@example.com'));
  const clash = await post(
    '/v1/account/password',
    { username: 'taken_name', password: 'long-password-3' },
    email,
  );
  expect(clash.statusCode).toBe(409);
  expect(clash.json()).toEqual({ error: 'Request rejected' });
});

test('a linking code cannot sign in, and a sign-in code cannot link', async () => {
  const cookie = await register('link_four');
  await post('/v1/account/email/code', { email: 'four@example.com' }, cookie);
  const linkCode = sent.get('four@example.com');
  expect((await post('/v1/auth/verify', { email: 'four@example.com', code: linkCode })).statusCode).toBe(401);
  await post('/v1/auth/otp', { email: 'five@example.com' });
  const signInCode = sent.get('five@example.com');
  const link = await post('/v1/account/email', { email: 'five@example.com', code: signInCode }, cookie);
  expect(link.statusCode).toBe(401);
});

test('another account cannot use a linking code sent for someone else', async () => {
  const owner = await register('link_six');
  const intruder = await register('link_seven');
  await post('/v1/account/email/code', { email: 'six@example.com' }, owner);
  const stolen = await post(
    '/v1/account/email',
    { email: 'six@example.com', code: sent.get('six@example.com') },
    intruder,
  );
  expect(stolen.statusCode).toBe(401);
});

test('linking requires a signed-in session', async () => {
  expect((await post('/v1/account/email/code', { email: 'x@example.com' })).statusCode).toBe(401);
  expect(
    (await post('/v1/account/password', { username: 'nobody', password: 'long-password-1' })).statusCode,
  ).toBe(401);
});

test('registering a username in use is a 409, not a server error', async () => {
  await register('dup_name');
  const again = await post('/v1/auth/register', { username: 'dup_name', password: 'long-password-1' });
  expect(again.statusCode).toBe(409);
});
