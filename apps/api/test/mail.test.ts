import { afterEach, expect, test, vi } from 'vitest';
import { config } from '../src/config';
import { mailer, parseSender } from '../src/lib/mail';

const production = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgres://riwaq:secret@db.example:5432/riwaq',
  SESSION_SECRET: 'x'.repeat(48),
  WEB_ORIGIN: 'https://riwaq.example',
  MAIL_FROM: 'Riwaq <codes@riwaq.example>',
} as const;
const mail = { to: 'judge@example.com', subject: 'Riwaq sign-in code', text: 'Your Riwaq code is 123456.' };

afterEach(() => vi.unstubAllGlobals());

test('parses a sender with or without a name', () => {
  expect(parseSender('Riwaq <codes@riwaq.example>')).toEqual({ name: 'Riwaq', email: 'codes@riwaq.example' });
  expect(parseSender('"Riwaq codes" <a@b.example>')).toEqual({ name: 'Riwaq codes', email: 'a@b.example' });
  expect(parseSender('codes@riwaq.example')).toEqual({ email: 'codes@riwaq.example' });
});

test('production accepts an HTTPS email API instead of SMTP, and still names what is missing', () => {
  expect(() => config({ ...production, BREVO_API_KEY: 'xkeysib-test' })).not.toThrow();
  expect(() => config({ ...production, RESEND_API_KEY: 're_test' })).not.toThrow();
  expect(() => config({ ...production })).toThrow('BREVO_API_KEY, RESEND_API_KEY or SMTP_URL');
  expect(() => config({ ...production, MAIL_FROM: undefined, BREVO_API_KEY: 'k' })).toThrow('MAIL_FROM');
});

test('sends through Brevo before SMTP', async () => {
  const fetch = vi.fn(async () => new Response('{}', { status: 201 }));
  vi.stubGlobal('fetch', fetch);
  const send = mailer(
    config({ ...production, BREVO_API_KEY: 'xkeysib-test', SMTP_URL: 'smtp://unused:587' }),
  );
  await send!(mail);
  const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('https://api.brevo.com/v3/smtp/email');
  expect((init.headers as Record<string, string>)['api-key']).toBe('xkeysib-test');
  expect(JSON.parse(String(init.body))).toEqual({
    sender: { name: 'Riwaq', email: 'codes@riwaq.example' },
    to: [{ email: 'judge@example.com' }],
    subject: mail.subject,
    textContent: mail.text,
  });
});

test('sends through Resend', async () => {
  const fetch = vi.fn(async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetch);
  await mailer(config({ ...production, RESEND_API_KEY: 're_test' }))!(mail);
  const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toBe('https://api.resend.com/emails');
  expect((init.headers as Record<string, string>).authorization).toBe('Bearer re_test');
  expect(JSON.parse(String(init.body))).toMatchObject({ from: production.MAIL_FROM, to: [mail.to] });
});

test('a refused send carries the provider status and message', async () => {
  vi.stubGlobal('fetch', async () => new Response('{"message":"sender not validated"}', { status: 400 }));
  await expect(mailer(config({ ...production, BREVO_API_KEY: 'k' }))!(mail)).rejects.toMatchObject({
    code: 'HTTP_400',
    message: expect.stringContaining('sender not validated'),
  });
});

test('no transport without MAIL_FROM or a provider', () => {
  expect(mailer(config({}))).toBeUndefined();
});
