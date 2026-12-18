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
import { authentication, account, linking } from './modules/auth';
import { homeRoutes } from './modules/homes';
import { weatherRoutes } from './modules/weather';
import { chatRoutes, providerRoutes } from './modules/chat';
import { deviceRoutes, relay } from './modules/devices';
import { services } from './modules/services';
import { type Context, fail } from './lib/context';
import { describeError } from './lib/errors';
import { defaultWebDist, serveWeb, servesWeb } from './web';
const loopback = ['localhost', '127.0.0.1', '[::1]'];
/**
 * Browser origins the API accepts. Outside production, a loopback WEB_ORIGIN also accepts the
 * other loopback names on the same port, so opening http://127.0.0.1:5173 instead of
 * http://localhost:5173 does not reject sign-in and other requests.
 */
export function allowedOrigins(webOrigin: string, env: string) {
  const origins = new Set([webOrigin]);
  const url = new URL(webOrigin);
  if (env !== 'production' && loopback.includes(url.hostname))
    for (const host of loopback) origins.add(`${url.protocol}//${host}${url.port ? ':' + url.port : ''}`);
  return origins;
}

/** The Content Security Policy for the web app when the API serves it. */
export const contentSecurityPolicy = {
  directives: {
    defaultSrc: ["'self'"],
    // ONNX Runtime and Tesseract compile WebAssembly.
    scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
    // Vision, OCR and reconstruction workers, and the service worker.
    workerSrc: ["'self'", 'blob:'],
    // Camera frames, previews, the QR code and map tiles.
    imgSrc: [
      "'self'",
      'data:',
      'blob:',
      'https://tile.openstreetmap.org',
      'https://*.tile.openstreetmap.org',
    ],
    mediaSrc: ["'self'", 'blob:'],
    // Place search, the Smart home tool's user-entered bridge URL, and the reconstruction
    // worker reading scanned frames with fetch(data: or blob: URL).
    connectSrc: [
      "'self'",
      'data:',
      'blob:',
      'https://geocoding-api.open-meteo.com',
      'https:',
      'http://127.0.0.1:*',
      'http://localhost:*',
    ],
    // React inline styles and Leaflet.
    styleSrc: ["'self'", "'unsafe-inline'"],
    fontSrc: ["'self'"],
    frameAncestors: ["'none'"],
    // Upgrading would rewrite the bridge's http://127.0.0.1 address to https.
    upgradeInsecureRequests: null,
  },
};

export async function buildApp(ctx: Context, deliver?: (email: string, code: string) => Promise<void>) {
  const c = ctx.config;
  const app = Fastify({
    logger:
      c.NODE_ENV === 'test'
        ? false
        : { redact: ['req.headers.authorization', 'req.headers.cookie', 'body', 'req.url', 'res.headers'] },
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: 512 * 1024,
    // Hosting platforms sit behind a proxy: take each visitor's address from X-Forwarded-For,
    // so rate limits apply per visitor rather than to everyone at once.
    trustProxy: c.NODE_ENV === 'production',
  }).withTypeProvider<ZodTypeProvider>();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  app.setErrorHandler((err, req, reply) => {
    const e = err as { statusCode?: number; code?: string };
    // Drizzle wraps driver errors, so a unique violation's SQLSTATE sits in the cause.
    const unique = describeError(err).code === '23505';
    const status = err instanceof ZodError ? 400 : unique ? 409 : (e.statusCode ?? 500);
    if (status >= 500)
      req.log.error({ status, route: req.routeOptions.url, error: describeError(err) }, 'Request failed');
    reply.code(status).send({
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
  await app.register(helmet, {
    contentSecurityPolicy,
    crossOriginEmbedderPolicy: false,
    // OpenStreetMap's tile servers refuse requests without a Referer, so send the origin only.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  });
  const origins = allowedOrigins(c.WEB_ORIGIN, c.NODE_ENV);
  await app.register(cors, {
    origin: [...origins],
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  });
  await app.register(cookie, { secret: c.SESSION_SECRET ?? randomBytes(32).toString('hex') });
  await app.register(rateLimit, {
    max: 120,
    timeWindow: '1 minute',
    redis: ctx.redis,
    // Only the API is limited: loading the web app fetches dozens of files at once.
    allowList: (req) => !req.url.startsWith('/v1'),
  });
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
          !origins.has(req.headers.origin) &&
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
        account(secured, ctx);
        linking(secured, ctx, deliver);
        homeRoutes(secured, ctx);
        chatRoutes(secured, ctx);
        deviceRoutes(secured, ctx);
        services(secured, ctx);
      });
    },
    { prefix: '/v1' },
  );
  if (servesWeb(c)) await serveWeb(app, c.WEB_DIST ?? defaultWebDist);
  await app.ready();
  return app;
}
