import { z } from 'zod';
import { providerId } from '@riwaq/shared';
const opt = z.string().min(1).optional();
export const configuration = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().max(65535).default(3000),
    // Defaults to 0.0.0.0 in production (behind the platform's proxy) and 127.0.0.1 elsewhere.
    HOST: z.string().min(1).optional(),
    WEB_ORIGIN: z.url().default('http://localhost:5173'),
    LOCAL_SERVICES: z.enum(['true', 'false']).default('false'),
    LOCAL_DB_DIR: opt,
    // Serve the built web app (apps/web/dist) from the API. Defaults to on in production.
    SERVE_WEB: z.enum(['true', 'false']).optional(),
    WEB_DIST: opt,
    DATABASE_URL: z.url().optional(),
    REDIS_URL: z.url().optional(),
    SMTP_URL: opt,
    MAIL_FROM: opt,
    // HTTPS email APIs, used before SMTP: Railway blocks outbound SMTP below its Pro plan.
    BREVO_API_KEY: opt,
    RESEND_API_KEY: opt,
    SESSION_SECRET: z.string().min(32).optional(),
    KMS_KEY_ID: opt,
    AI_PROVIDER: providerId.or(z.literal('auto')).default('auto'),
    AI_FALLBACK_ORDER: z
      .string()
      .default('anthropic,openai,google')
      .transform((v) => v.split(',').map((x) => x.trim()))
      .pipe(z.array(providerId).min(1)),
    ANTHROPIC_API_KEY: opt,
    OPENAI_API_KEY: opt,
    GEMINI_API_KEY: opt,
    ANTHROPIC_MODEL: opt,
    OPENAI_MODEL: opt,
    GEMINI_MODEL: opt,
    AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(64).max(8192).default(1500),
    AI_DAILY_TOKEN_BUDGET_PER_USER: z.coerce.number().int().positive().default(200000),
    S3_ENDPOINT: z.url().optional(),
    S3_BUCKET: opt,
    VAPID_PUBLIC_KEY: opt,
    VAPID_PRIVATE_KEY: opt,
    VAPID_CONTACT: opt,
    UAE_PASS_ISSUER: z.url().optional(),
    UAE_PASS_ID: opt,
    UAE_PASS_SECRET: opt,
  })
  .superRefine((c, ctx) => {
    if ((c.SMTP_URL || c.BREVO_API_KEY || c.RESEND_API_KEY) && !c.MAIL_FROM)
      ctx.addIssue({ code: 'custom', message: 'MAIL_FROM is required when email delivery is configured' });
    if (c.NODE_ENV === 'production') {
      const missing = [
        !c.DATABASE_URL && 'DATABASE_URL',
        !c.SESSION_SECRET && 'SESSION_SECRET (at least 32 characters)',
        !c.WEB_ORIGIN.startsWith('https://') && 'an https:// WEB_ORIGIN',
        !c.SMTP_URL && !c.BREVO_API_KEY && !c.RESEND_API_KEY && 'BREVO_API_KEY, RESEND_API_KEY or SMTP_URL',
        !c.MAIL_FROM && 'MAIL_FROM',
      ].filter(Boolean);
      // Redis, S3, Web Push, KMS and UAE PASS stay optional: the features that need them stay off.
      if (missing.length)
        ctx.addIssue({ code: 'custom', message: 'Production requires ' + missing.join(', ') });
    }
  })
  .transform((c) => ({ ...c, HOST: c.HOST ?? (c.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1') }));
export type Config = z.infer<typeof configuration>;
export const config = (env: NodeJS.ProcessEnv) =>
  configuration.parse(Object.fromEntries(Object.entries(env).filter(([, v]) => v !== '')));
/** The one-click local system: it runs background jobs in-process and signs everyone out on each launch. */
export const localSystem = (c: Config) => c.NODE_ENV === 'development' && c.LOCAL_SERVICES === 'true';
