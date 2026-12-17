import Fastify, { LogController } from 'fastify';
import cookie from '@fastify/cookie';
import helmet from '@fastify/helmet';
import cors from '@fastify/cors';
import websocket from '@fastify/websocket';
import swagger from '@fastify/swagger';
import swaggerUI from '@fastify/swagger-ui';
import rateLimit from '@fastify/rate-limit';
import {
  serializerCompiler,
  validatorCompiler,
  jsonSchemaTransform,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod';
import { randomBytes } from 'node:crypto';
import { ZodError } from 'zod';
import { authentication, account } from './modules/auth';
import { homeRoutes } from './modules/homes';
import { weatherRoutes } from './modules/weather';
import { chatRoutes, providerRoutes } from './modules/chat';
import { deviceRoutes, relay } from './modules/devices';
import { services } from './modules/services';
import { type Context, fail } from './lib/context';
export async function buildApp(ctx: Context, deliver?: (email: string, code: string) => Promise<void>) {
  const c = ctx.config;
  const app = Fastify({
    logger:
      c.NODE_ENV === 'test'
        ? false
        : { redact: ['req.headers.authorization', 'req.headers.cookie', 'body', 'req.url', 'res.headers'] },
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 512 * 1024,
  }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((err, req, reply) => {
    const e = err as { statusCode?: number; code?: string };
    const status = err instanceof ZodError ? 400 : e.code === '23505' ? 409 : (e.statusCode ?? 500);
    if (status >= 500) req.log.error({ status, route: req.routeOptions.url }, 'Request failed');
    reply
      .code(status)
      .send({
        error:
          status >= 500
            ? 'Service unavailable'
            : status === 403
              ? 'Forbidden'
              : status === 401
                ? 'Sign in required'
                : 'Request rejected',
      });
  });
  await app.register(helmet);
  await app.register(cors, {
    origin: c.WEB_ORIGIN,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  await app.register(cookie, { secret: c.SESSION_SECRET ?? randomBytes(32).toString('hex') });
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute', redis: ctx.redis });
  await app.register(websocket, { options: { maxPayload: 8192 } });
  await app.register(swagger, {
    openapi: { openapi: '3.1.0', info: { title: 'Riwaq', version: '1.0.0' } },
    transform: jsonSchemaTransform,
  });
  await app.register(swaggerUI, { routePrefix: '/docs' });
  await app.register(
    async (server) => {
      const v1 = server.withTypeProvider<ZodTypeProvider>();
      v1.addHook('onRequest', async (req, reply) => {
        reply.header('Cache-Control', 'no-store');
        if (
          req.headers.origin &&
          req.headers.origin !== c.WEB_ORIGIN &&
          !['GET', 'HEAD', 'OPTIONS'].includes(req.method)
        )
          fail(403, 'Origin rejected');
      });
      v1.get('/health', async () => ({ ok: true }));
      const authorize = authentication(v1, ctx, deliver);
      weatherRoutes(v1, ctx);
      providerRoutes(v1, ctx);
      relay(v1, ctx);
      await v1.register(async (instance) => {
        const secured = instance.withTypeProvider<ZodTypeProvider>();
        secured.addHook('onRequest', authorize);
        secured.addHook('onRequest', async (req) => {
          if (
            req.user.role === 'analyst' &&
            ![
              '/v1/analytics/regions',
              '/v1/auth/me',
              '/v1/auth/logout',
              '/v1/account',
              '/v1/account/export',
            ].includes(req.routeOptions.url ?? '')
          )
            fail(403, 'Aggregate access only');
        });
        account(secured, ctx);
        homeRoutes(secured, ctx);
        chatRoutes(secured, ctx);
        deviceRoutes(secured, ctx);
        services(secured, ctx);
      });
    },
    { prefix: '/v1' },
  );
  await app.ready();
  return app;
}
