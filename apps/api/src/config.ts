import { z } from 'zod';
import { providerId } from '@riwaq/shared';
const opt = z.string().min(1).optional();
export const configuration = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().max(65535).default(3000),
    HOST: z.string().default('127.0.0.1'),
    WEB_ORIGIN: z.url().default('http://localhost:5173'),
    LOCAL_SERVICES: z.enum(['true', 'false']).default('false'),
    LOCAL_DB_DIR: opt,
    DATABASE_URL: z.url().optional(),
    REDIS_URL: z.url().optional(),
    SMTP_URL: opt,
    MAIL_FROM: opt,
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
    if (c.SMTP_URL && !c.MAIL_FROM)
      ctx.addIssue({ code: 'custom', message: 'MAIL_FROM is required when SMTP_URL is configured' });
    if (
      c.NODE_ENV === 'production' &&
      (!c.DATABASE_URL ||
        !c.REDIS_URL ||
        !c.SMTP_URL ||
        !c.MAIL_FROM ||
        !c.SESSION_SECRET ||
        !c.WEB_ORIGIN.startsWith('https://'))
    )
      ctx.addIssue({
        code: 'custom',
        message:
          'Production requires PostgreSQL, Redis, SMTP, MAIL_FROM, SESSION_SECRET and an HTTPS WEB_ORIGIN',
      });
  });
export type Config = z.infer<typeof configuration>;
export const config = (env: NodeJS.ProcessEnv) =>
  configuration.parse(Object.fromEntries(Object.entries(env).filter(([, v]) => v !== '')));
