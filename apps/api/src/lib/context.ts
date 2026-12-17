import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  RawServerDefault,
  RawRequestDefaultExpression,
  RawReplyDefaultExpression,
  FastifyBaseLogger,
} from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Database, users } from '@riwaq/db';
import type { Config } from '../config';
import type { Redis } from 'ioredis';
import type { Queue } from 'bullmq';
import { z } from 'zod';
export type App = FastifyInstance<
  RawServerDefault,
  RawRequestDefaultExpression,
  RawReplyDefaultExpression,
  FastifyBaseLogger,
  ZodTypeProvider
>;
export type Context = {
  db: Database;
  config: Config;
  redis?: Redis;
  queue?: Queue;
  localJobs?: { wake: () => void };
};
declare module 'fastify' {
  interface FastifyRequest {
    user: typeof users.$inferSelect;
  }
}
export type Handler = (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
export function fail(statusCode: number, message: string): never {
  throw Object.assign(Error(message), { statusCode });
}
export const id = z.object({ id: z.uuid() });
export function role(req: FastifyRequest, ...roles: string[]) {
  if (!roles.includes(req.user.role)) fail(403, 'Forbidden');
}
