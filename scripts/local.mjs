import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { startSimulator } from './simulate-home.mjs';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const node = process.execPath;
const env = { ...process.env, NODE_ENV: 'development', LOCAL_SERVICES: process.env.LOCAL_SERVICES || 'true' };
env.WEB_ORIGIN ||= 'http://localhost:' + (env.VITE_WEB_PORT || '5173');
const api = 'http://127.0.0.1:' + (env.PORT || '3000');
const services = new Set();
let closing = false;
let simulator;

function stop(code = 0) {
  if (closing) return;
  closing = true;
  simulator?.close();
  for (const service of services) service.kill();
  process.exitCode = code;
}
function start(label, dir, args) {
  const service = spawn(node, args, { cwd: new URL(dir, root), env, stdio: 'inherit' });
  services.add(service);
  service.once('error', () => {
    console.error('Could not start ' + label + '.');
    stop(1);
  });
  service.once('exit', (code) => {
    services.delete(service);
    if (!closing) {
      console.error(label + ' exited.');
      stop(code || 1);
    }
  });
}
async function waitForApi() {
  const deadline = Date.now() + 90_000;
  while (!closing && Date.now() < deadline) {
    try {
      if ((await fetch(api + '/v1/health', { signal: AbortSignal.timeout(1000) })).ok) return;
    } catch {
      // The embedded database can take a few seconds to initialize.
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  if (!closing) throw Error('The local API did not start in time.');
}

process.once('SIGINT', () => stop());
process.once('SIGTERM', () => stop());
try {
  if (Boolean(env.REDIS_URL) !== Boolean(env.DATABASE_URL))
    throw Error('Configure DATABASE_URL and REDIS_URL together for the separate worker.');
  if (!existsSync(fileURLToPath(new URL('node_modules/tsx/package.json', root))))
    throw Error('Run pnpm install before starting Riwaq.');
  async function runOnce(dir, args, label) {
    const child = spawn(node, args, { cwd: new URL(dir, root), env, stdio: 'inherit' });
    services.add(child);
    try {
      const [code] = await once(child, 'exit');
      if (code !== 0) throw Error(label + ' failed.');
    } finally {
      services.delete(child);
    }
  }
  if (env.DATABASE_URL)
    await runOnce('packages/db/', ['--import', 'tsx', 'src/migrate.ts'], 'Database migration');
  const vite = 'node_modules/vite/bin/vite.js';
  const preview = !process.argv.includes('--dev') && env.LOCAL_WEB_MODE !== 'dev';
  if (preview) await runOnce('apps/web/', [vite, 'build'], 'Web build');
  start('API', 'apps/api/', ['--import', 'tsx', 'src/server.ts']);
  await waitForApi();
  if (!closing) {
    if (env.REDIS_URL) start('Worker', 'apps/worker/', ['--import', 'tsx', 'src/index.ts']);
    if (env.LOCAL_SIMULATE_BRIDGE === 'true') {
      if (env.BRIDGE_URL || env.PAIR_KEY || env.HA_URL || env.HA_TOKEN)
        throw Error('Use either the local device simulator or the configured Home Assistant bridge.');
      const token = randomBytes(32).toString('hex');
      const simulatorPort = Number(env.LOCAL_SIMULATOR_PORT || '8791');
      simulator = startSimulator(simulatorPort, token);
      await once(simulator, 'listening');
      Object.assign(env, {
        PAIR_KEY: randomBytes(32).toString('hex'),
        HA_TOKEN: token,
        HA_URL: 'http://127.0.0.1:' + simulatorPort,
        ORIGINS: env.WEB_ORIGIN,
        CLIMATE_ENTITY: 'climate.simulated',
        METER_ENTITY: 'sensor.simulated_energy',
      });
      console.log(
        'Simulated Home Assistant bridge. Use http://127.0.0.1:' +
          (env.BRIDGE_PORT || '8790') +
          ' in the studio Smart home tool.',
      );
      console.log('Temporary simulator pairing key: ' + env.PAIR_KEY);
    }
    if (env.BRIDGE_URL || env.PAIR_KEY) start('Bridge', 'apps/bridge/', ['--import', 'tsx', 'src/index.ts']);
    start('Web', 'apps/web/', preview ? [vite, 'preview'] : [vite]);
    console.log('Riwaq is starting at ' + env.WEB_ORIGIN);
  }
} catch (error) {
  console.error(error.message);
  stop(1);
}
