import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto';
import { and, eq, gt, lt, sql } from 'drizzle-orm';
import { codes, passwords, sessions, users } from '@riwaq/db';
import { describeError } from '../../lib/errors';
import { accountEmail, passwordCredentials, profileUpdate, verifyCode } from '@riwaq/shared';
import type { Database } from '@riwaq/db';
import { type App, type Context, type Handler, fail } from '../../lib/context';
import nodemailer from 'nodemailer';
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
export function authentication(
  app: App,
  { db, config: c }: Context,
  delivery?: (email: string, code: string) => Promise<void>,
): Handler {
  const secret = c.SESSION_SECRET ?? randomBytes(32).toString('hex');
  const digest = (address: string, code: string) =>
    createHmac('sha256', secret)
      .update(address + '|' + code)
      .digest('hex');
  const secure = c.NODE_ENV === 'production' || c.WEB_ORIGIN.startsWith('https://');
  const cookie = { secure, path: '/', httpOnly: true, sameSite: 'lax' as const };
  const send =
    delivery ??
    (async (email: string, code: string) => {
      if (c.SMTP_URL) {
        await nodemailer
          .createTransport(c.SMTP_URL, {
            connectionTimeout: 15_000,
            greetingTimeout: 15_000,
            socketTimeout: 30_000,
          })
          .sendMail({
            from: c.MAIL_FROM,
            to: email,
            subject: 'Riwaq sign-in code',
            text: 'Your Riwaq code is ' + code + '. It expires in 10 minutes.',
          });
        return;
      }
      if (c.NODE_ENV !== 'development' || c.HOST !== '127.0.0.1') fail(503, 'Configure SMTP');
      console.info('Local Riwaq sign-in code (development only) · ' + code);
    });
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
  const limits = { rateLimit: { max: 6, timeWindow: '10 minutes' } };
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
    localCodes: !delivery && !c.SMTP_URL && c.NODE_ENV === 'development' && c.HOST === '127.0.0.1',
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
