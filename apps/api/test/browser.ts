import { config } from '../src/config';
import { buildApp } from '../src/app';
import { openDatabase } from '@riwaq/db';
// Isolated, loopback-only Playwright fixture. Codes are never sent to a mailbox.
const { db } = await openDatabase();
let latest = '';
const api = await buildApp(
  { db, config: config({ NODE_ENV: 'test', WEB_ORIGIN: 'http://127.0.0.1:4173' }) },
  async (_, code) => {
    latest = code;
  },
);
await api.listen({ port: 3101, host: '127.0.0.1' });
const { createServer } = await import('node:http');
createServer((req, res) => {
  if (req.url !== '/code') {
    res.writeHead(404);
    res.end();
    return;
  }
  res.end(latest);
}).listen(3102, '127.0.0.1');
