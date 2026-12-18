import type { FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { basename, relative, resolve, sep } from 'node:path';
import type { Config } from './config';

/** The built web app, next to the API in the monorepo. */
export const defaultWebDist = resolve(import.meta.dirname, '../../web/dist');

/** Serve the built web app when SERVE_WEB is true, or by default in production. */
export const servesWeb = (c: Config) => (c.SERVE_WEB ? c.SERVE_WEB === 'true' : c.NODE_ENV === 'production');

// Files that must be revalidated on every visit, so a new deploy reaches users.
const entryFiles = new Set(['index.html', 'sw.js', 'manifest.webmanifest', 'registerSW.js']);
// Vite's content hash: name-[8 characters].ext.
const hashed = /-[\w-]{8}\.\w+$/;

/** The Cache-Control header for a file, by its path inside dist (with forward slashes). */
export function cacheControl(path: string) {
  if (entryFiles.has(path)) return 'no-cache';
  if (path.startsWith('assets/') && hashed.test(path)) return 'public, max-age=31536000, immutable';
  // Vision models and OCR data are large and rarely change.
  if (path.startsWith('models/') || path.startsWith('ocr/')) return 'public, max-age=2592000';
  return 'public, max-age=3600';
}

/**
 * Serves apps/web/dist at /. A GET for a page path (no file extension) outside /v1 and /docs
 * returns index.html, so deep links such as /design open the app, which routes them.
 */
export async function serveWeb(app: FastifyInstance, root: string) {
  if (!existsSync(resolve(root, 'index.html')))
    throw Error(`The web app is not built: ${root} has no index.html. Run pnpm --filter @riwaq/web build.`);
  await app.register(fastifyStatic, {
    root,
    wildcard: false,
    cacheControl: false,
    setHeaders(res, path) {
      res.setHeader('Cache-Control', cacheControl(relative(root, path).split(sep).join('/')));
    },
  });
  app.setNotFoundHandler((req, reply) => {
    const path = req.url.split('?')[0];
    const page =
      (req.method === 'GET' || req.method === 'HEAD') &&
      !/^\/(v1|docs)(\/|$)/.test(path) &&
      !basename(path).includes('.');
    if (page) return reply.header('Cache-Control', 'no-cache').sendFile('index.html');
    return reply.code(404).send({ error: 'Not found' });
  });
}
