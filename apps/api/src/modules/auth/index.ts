import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import { and, eq, gt, isNull, lt, sql } from 'drizzle-orm';
import { codes, passwords, sessions, users } from '@riwaq/db';
import { describeError } from '../../lib/errors';
import { accountEmail, passwordCredentials, profileUpdate, verifyCode } from '@riwaq/shared';
import type { Database } from '@riwaq/db';
import { type App, type Context, type Handler, fail } from '../../lib/context';
import { mailer } from '../../lib/mail';
import type { Config } from '../../config';
import type { FastifyReply } from 'fastify';
import * as oidc from 'openid-client';
import { hashPassword, verifyPassword } from './passwords';
export const hash = (s: string) => createHash('sha256').update(s).digest('hex');
/** The signed-in user's own account details, as returned by sign-in and /auth/me. */
export async function profile(db: Database, user: typeof users.$inferSelect) {
  const [credential] = await db
    .select({ username: passwords.username })
    .from(passwords)
    .where(eq(passwords.userId, user.id));
  const username = credential?.username ?? null;
  return {
    id: user.id,
    role: user.role,
    locale: user.locale,
    name: user.displayName ?? username ?? user.email,
    displayName: user.displayName,
    username,
    email: user.email,
    authProvider: user.authProvider,
    createdAt: user.createdAt,
  };
}
/** Sign-in attempts per visitor: 6 per 10 minutes. */
const limits = { rateLimit: { max: 6, timeWindow: '10 minutes' } };

type Delivery = (email: string, code: string) => Promise<void>;

/**
 * Sends a sign-in or linking code: through the test fixture's delivery, the configured email
 * transport, or (local development only) the Riwaq window.
 */
function codeSender(c: Config, delivery?: Delivery): Delivery {
  if (delivery) return delivery;
  const transport = mailer(c);
  return async (email, code) => {
    if (transport) {
      await transport({
        to: email,
        subject: 'Riwaq sign-in code',
        text: 'Your Riwaq code is ' + code + '. It expires in 10 minutes.',
      });
      return;
    }
    if (c.NODE_ENV !== 'development' || c.HOST !== '127.0.0.1') fail(503, 'Configure email delivery');
    console.info('Local Riwaq sign-in code (development only) · ' + code);
  };
}

export function authentication(app: App, { db, config: c }: Context, delivery?: Delivery): Handler {
  const secret = c.SESSION_SECRET ?? randomBytes(32).toString('hex');
  const digest = (address: string, code: string) =>
    createHmac('sha256', secret)
      .update(address + '|' + code)
      .digest('hex');
  const secure = c.NODE_ENV === 'production' || c.WEB_ORIGIN.startsWith('https://');
  const cookie = { secure, path: '/', httpOnly: true, sameSite: 'lax' as const };
  const send = codeSender(c, delivery);
  const emailConfigured = !!mailer(c);
  async function issueSession(reply: FastifyReply, user: typeof users.$inferSelect) {
    const token = randomBytes(32).toString('hex');
    const maxAge = 7 * 86400;
    await db
      .insert(sessions)
      .values({ hash: hash(token), userId: user.id, expiresAt: new Date(Date.now() + maxAge * 1000) });
    // A browser-session cookie: closing the browser signs out. The server still caps it at maxAge.
    reply.setCookie('riwaq', token, cookie);
    return profile(db, user);
  }
  async function signIn(reply: FastifyReply, email: string, authProvider = 'otp') {
    const [user] = await db
      .insert(users)
      .values({ email, authProvider })
      .onConflictDoUpdate({ target: users.email, set: { authProvider } })
      .returning();
    return issueSession(reply, user);
  }
  app.post(
    '/auth/register',
    { schema: { body: passwordCredentials }, config: limits },
    async (req, reply) => {
      const { username, password } = req.body;
      const passwordHash = await hashPassword(password);
      const user = await db.transaction(async (tx) => {
        const [user] = await tx.insert(users).values({ authProvider: 'password' }).returning();
        await tx.insert(passwords).values({ username, userId: user.id, passwordHash });
        return user;
      });
      return issueSession(reply, user);
    },
  );
  app.post(
    '/auth/password',
    { schema: { body: passwordCredentials }, config: limits },
    async (req, reply) => {
      const { username, password } = req.body;
      const [record] = await db
        .select({ user: users, hash: passwords.passwordHash })
        .from(passwords)
        .innerJoin(users, eq(users.id, passwords.userId))
        .where(eq(passwords.username, username));
      const valid = await verifyPassword(password, record?.hash);
      if (!record || !valid) fail(401, 'Invalid username or password');
      return issueSession(reply, record.user);
    },
  );
  app.post('/auth/otp', { schema: { body: accountEmail }, config: limits }, async (req) => {
    const { email } = req.body;
    const code = randomInt(100000, 1000000).toString();
    const data = { email, hash: digest(email, code), attempts: 0, expiresAt: new Date(Date.now() + 600000) };
    await db.insert(codes).values(data).onConflictDoUpdate({ target: codes.email, set: data });
    try {
      await send(email, code);
    } catch (err) {
      req.log.error({ error: describeError(err) }, 'Email delivery failed');
      await db.delete(codes).where(and(eq(codes.email, email), eq(codes.hash, data.hash)));
      fail(503, 'Email delivery unavailable');
    }
    return { sent: true };
  });
  app.post('/auth/verify', { schema: { body: verifyCode }, config: limits }, async (req, reply) => {
    const { email, code } = req.body;
    const [row] = await db
      .delete(codes)
      .where(
        and(
          eq(codes.email, email),
          eq(codes.hash, digest(email, code)),
          lt(codes.attempts, 5),
          gt(codes.expiresAt, new Date()),
        ),
      )
      .returning();
    if (!row) {
      await db
        .update(codes)
        .set({ attempts: sql`${codes.attempts}+1` })
        .where(eq(codes.email, email));
      fail(401, 'Invalid or expired code');
    }
    return signIn(reply, email);
  });
  app.get('/auth/options', async () => ({
    uaepass: !!(c.UAE_PASS_ISSUER && c.UAE_PASS_ID && c.UAE_PASS_SECRET),
    // Without SMTP, local development prints sign-in codes in the Riwaq window instead.
    localCodes: !delivery && !emailConfigured && c.NODE_ENV === 'development' && c.HOST === '127.0.0.1',
  }));
  if (c.UAE_PASS_ISSUER && c.UAE_PASS_ID && c.UAE_PASS_SECRET) {
    const callback = c.WEB_ORIGIN + '/v1/auth/uaepass/callback';
    const discover = () => oidc.discovery(new URL(c.UAE_PASS_ISSUER!), c.UAE_PASS_ID!, c.UAE_PASS_SECRET);
    app.get('/auth/uaepass', async (req, reply) => {
      const client = await discover(),
        state = oidc.randomState(),
        verifier = oidc.randomPKCECodeVerifier();
      reply.setCookie('oidc', JSON.stringify({ state, verifier }), { ...cookie, maxAge: 300, signed: true });
      return reply.redirect(
        oidc.buildAuthorizationUrl(client, {
          scope: 'openid email',
          redirect_uri: callback,
          state,
          code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
          code_challenge_method: 'S256',
        }).href,
      );
    });
    app.get('/auth/uaepass/callback', async (req, reply) => {
      const signed = req.unsignCookie(req.cookies.oidc || '');
      if (!signed.valid) fail(401, 'Expired login');
      const { state, verifier } = JSON.parse(signed.value!);
      const client = await discover();
      const token = await oidc.authorizationCodeGrant(
        client,
        new URL(callback + new URL(req.url, c.WEB_ORIGIN).search),
        { pkceCodeVerifier: verifier, expectedState: state, idTokenExpected: true },
      );
      const info = await oidc.fetchUserInfo(client, token.access_token, token.claims()!.sub);
      if (!info.email || info.email_verified !== true) fail(401, 'Verified email required');
      await signIn(reply, info.email.toLowerCase(), 'uaepass');
      return reply.clearCookie('oidc', { path: '/' }).redirect(c.WEB_ORIGIN);
    });
  }
  return async (req) => {
    const token = req.cookies.riwaq;
    if (!token) fail(401, 'Sign in required');
    const [row] = await db
      .select({ user: users })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(and(eq(sessions.hash, hash(token)), gt(sessions.expiresAt, new Date())));
    if (!row) fail(401, 'Session expired');
    req.user = row.user;
  };
}
export function account(app: App, { db }: Context) {
  app.get('/auth/me', async (req) => profile(db, req.user));
  app.patch('/auth/me', { schema: { body: profileUpdate } }, async (req) => {
    const [user] = await db
      .update(users)
      .set({ displayName: req.body.displayName || null })
      .where(eq(users.id, req.user.id))
      .returning();
    return profile(db, user);
  });
  app.post('/auth/logout', async (req, reply) => {
    await db.delete(sessions).where(eq(sessions.hash, hash(req.cookies.riwaq!)));
    reply.clearCookie('riwaq', { path: '/' });
    return { ok: true };
  });
}

/**
 * Linking the second sign-in method to the signed-in account. Nothing is merged: an email that
 * belongs to another account, or a username already in use, is refused.
 */
export function linking(app: App, { db, config: c }: Context, delivery?: Delivery) {
  const send = codeSender(c, delivery);
  const secret = c.SESSION_SECRET ?? randomBytes(32).toString('hex');
  // Bound to the account and to linking, so a sign-in code cannot link and a linking code cannot sign in.
  const digest = (userId: string, email: string, code: string) =>
    createHmac('sha256', secret)
      .update('link|' + userId + '|' + email + '|' + code)
      .digest('hex');
  app.post('/account/email/code', { schema: { body: accountEmail }, config: limits }, async (req) => {
    const { email } = req.body;
    if (req.user.email) fail(409, 'This account already has an email');
    const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
    if (taken) fail(409, 'This email cannot be added');
    const code = randomInt(100000, 1000000).toString();
    const data = {
      email,
      hash: digest(req.user.id, email, code),
      attempts: 0,
      expiresAt: new Date(Date.now() + 600000),
    };
    await db.insert(codes).values(data).onConflictDoUpdate({ target: codes.email, set: data });
    try {
      await send(email, code);
    } catch (err) {
      req.log.error({ error: describeError(err) }, 'Email delivery failed');
      await db.delete(codes).where(and(eq(codes.email, email), eq(codes.hash, data.hash)));
      fail(503, 'Email delivery unavailable');
    }
    return { sent: true };
  });
  app.post('/account/email', { schema: { body: verifyCode }, config: limits }, async (req) => {
    const { email, code } = req.body;
    const [row] = await db
      .delete(codes)
      .where(
        and(
          eq(codes.email, email),
          eq(codes.hash, digest(req.user.id, email, code)),
          lt(codes.attempts, 5),
          gt(codes.expiresAt, new Date()),
        ),
      )
      .returning();
    if (!row) {
      await db
        .update(codes)
        .set({ attempts: sql`${codes.attempts}+1` })
        .where(eq(codes.email, email));
      fail(401, 'Invalid or expired code');
    }
    // An email taken by another account in the meantime fails the unique index: 409.
    const [user] = await db
      .update(users)
      .set({ email })
      .where(and(eq(users.id, req.user.id), isNull(users.email)))
      .returning();
    if (!user) fail(409, 'This account already has an email');
    return profile(db, user);
  });
  app.post('/account/password', { schema: { body: passwordCredentials }, config: limits }, async (req) => {
    const { username, password } = req.body;
    const [existing] = await db
      .select({ username: passwords.username })
      .from(passwords)
      .where(eq(passwords.userId, req.user.id));
    if (existing) fail(409, 'This account already has a password');
    // A username in use fails the primary key: 409.
    await db
      .insert(passwords)
      .values({ username, userId: req.user.id, passwordHash: await hashPassword(password) });
    return profile(db, req.user);
  });
}
