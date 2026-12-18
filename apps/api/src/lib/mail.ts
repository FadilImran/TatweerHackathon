import nodemailer from 'nodemailer';
import type { Config } from '../config';

export type Mail = { to: string; subject: string; text: string };

/** Splits "Riwaq <codes@example.com>" into a name and an address. A bare address has no name. */
export function parseSender(from: string) {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  return match
    ? { name: match[1].replace(/^"|"$/g, '') || undefined, email: match[2] }
    : { email: from.trim() };
}

async function post(url: string, headers: Record<string, string>, body: unknown) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    // The provider's error text names the problem (an unverified sender, a bad key); it holds no secrets.
    const detail = (await response.text()).slice(0, 200);
    throw Object.assign(new Error(`Email API returned ${response.status}: ${detail}`), {
      code: 'HTTP_' + response.status,
    });
  }
}

/**
 * The configured email transport, or undefined when none is set. HTTPS APIs (Brevo, Resend) come
 * first: hosting platforms such as Railway block outbound SMTP on their smaller plans.
 */
export function mailer(c: Config): ((mail: Mail) => Promise<void>) | undefined {
  const from = c.MAIL_FROM;
  if (!from) return undefined;
  if (c.BREVO_API_KEY) {
    const key = c.BREVO_API_KEY;
    return ({ to, subject, text }) =>
      post(
        'https://api.brevo.com/v3/smtp/email',
        { 'api-key': key },
        { sender: parseSender(from), to: [{ email: to }], subject, textContent: text },
      );
  }
  if (c.RESEND_API_KEY) {
    const key = c.RESEND_API_KEY;
    return ({ to, subject, text }) =>
      post(
        'https://api.resend.com/emails',
        { authorization: 'Bearer ' + key },
        { from, to: [to], subject, text },
      );
  }
  if (c.SMTP_URL) {
    const transport = nodemailer.createTransport(c.SMTP_URL, {
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 30_000,
    });
    return async ({ to, subject, text }) => {
      await transport.sendMail({ from, to, subject, text });
    };
  }
  return undefined;
}
