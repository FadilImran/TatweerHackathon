import { config } from '../src/config';
import { buildApp } from '../src/app';
import { openDatabase } from '@riwaq/db';
// Isolated, loopback-only Playwright fixture. Codes are never sent to a mailbox.
// E2E_PORT_BASE moves all three test ports (API, code lookup, web) so parallel runs do not collide.
const base = Number(process.env.E2E_PORT_BASE || 3100);
const webPort = Number(process.env.E2E_WEB_PORT || 4173);
const { db } = await openDatabase();
let latest = '';
const api = await buildApp(
  { db, config: config({ NODE_ENV: 'test', WEB_ORIGIN: 'http://127.0.0.1:' + webPort }) },
  async (_, code) => {
    latest = code;
  },
);
await api.listen({ port: base + 1, host: '127.0.0.1' });
const { createServer } = await import('node:http');
createServer((req, res) => {
  if (req.url !== '/code') {
    res.writeHead(404);
    res.end();
    return;
  }
  res.end(latest);
}).listen(base + 2, '127.0.0.1');
