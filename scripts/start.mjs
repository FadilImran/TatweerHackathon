// One-step launcher behind Start_Riwaq.cmd (Windows) and Start_Riwaq.command (macOS).
// Checks Node, creates .env from .env.example, installs packages when needed, starts the
// full local system (scripts/local.mjs) and opens the browser once the app is ready.
// Set RIWAQ_NO_BROWSER=1 to skip opening the browser.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, statSync } from 'node:fs';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
process.chdir(root);
const windows = process.platform === 'win32';
const say = (text = '') => console.log(text);
function fail(text) {
  console.error('\n' + text + '\n');
  process.exit(1);
}

say('Riwaq · cooling studio');
say('======================');

// 1. Node.js 22.13 or newer.
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13))
  fail(
    `Riwaq needs Node.js 22.13 or newer (found ${process.versions.node}).\n` +
      'Install the current Node.js 22 LTS from https://nodejs.org and run this file again.',
  );

// 2. Local settings.
if (!existsSync('.env')) {
  copyFileSync('.env.example', '.env');
  say('Created .env from .env.example (local settings; edit it to add API keys or SMTP).');
}
try {
  process.loadEnvFile('.env');
} catch {
  // A missing or unreadable .env just means the defaults are used.
}
const webPort = Number(process.env.VITE_WEB_PORT || 5173);
const webOrigin = process.env.WEB_ORIGIN || `http://localhost:${webPort}`;

/** True when anything accepts connections on the port, over IPv4 or IPv6 ("localhost" may be either). */
async function portInUse(port) {
  const probe = (host) =>
    new Promise((resolve) => {
      const socket = connect({ port, host });
      socket.once('connect', () => (socket.destroy(), resolve(true)));
      socket.once('error', () => resolve(false));
      socket.setTimeout(800, () => (socket.destroy(), resolve(false)));
    });
  return (await probe('127.0.0.1')) || (await probe('::1'));
}
function openBrowser(url) {
  if (process.env.RIWAQ_NO_BROWSER === '1') return;
  const [command, args] = windows
    ? ['cmd', ['/c', 'start', '""', url]]
    : process.platform === 'darwin'
      ? ['open', [url]]
      : ['xdg-open', [url]];
  spawn(command, args, { stdio: 'ignore', detached: true, windowsVerbatimArguments: windows }).unref();
}

// 3. Already running? Reuse a healthy Riwaq; refuse to start next to anything else on our ports.
const apiPort = Number(process.env.PORT || 3000);
async function riwaqHealthy() {
  try {
    return (await fetch(webOrigin + '/v1/health', { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
}
if (await riwaqHealthy()) {
  say(`\nRiwaq is already running at ${webOrigin}. Opening it in your browser.`);
  say('To restart it, close the other Riwaq window first, then run this file again.');
  openBrowser(webOrigin);
  process.exit(0);
}
for (const [port, role] of [
  [webPort, 'the Riwaq web app'],
  [apiPort, 'the Riwaq API'],
])
  if (await portInUse(port))
    fail(
      `Port ${port}, used by ${role}, is taken by another program or by a copy of Riwaq that stopped responding.\n` +
        'Close that program (or restart the computer), then run this file again.',
    );

// 4. Install packages on the first run and whenever the lockfile changes.
const marker = 'node_modules/.modules.yaml';
if (!existsSync(marker) || statSync('pnpm-lock.yaml').mtimeMs > statSync(marker).mtimeMs) {
  say('\nInstalling packages (first run or after an update). This can take a few minutes…');
  const install = spawnSync('npx --yes pnpm@10.32.1 install --frozen-lockfile', {
    stdio: 'inherit',
    shell: true,
  });
  if (install.status !== 0)
    fail('Package installation failed. Check your internet connection and run this file again.');
}

// 5. Start the system and open the browser when the web app answers.
say('\nStarting Riwaq: the database, API and web app run on this computer.');
say('The first start builds the app, which can take a minute or two.');
say('Keep this window open while you use Riwaq. Press Ctrl+C here to stop it.\n');
const system = spawn(process.execPath, ['--env-file-if-exists=.env', 'scripts/local.mjs'], {
  stdio: 'inherit',
});
const stop = () => system.kill('SIGINT');
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
system.once('exit', (code) => process.exit(code ?? 0));

const deadline = Date.now() + 5 * 60_000;
while (Date.now() < deadline && system.exitCode === null) {
  try {
    if ((await fetch(webOrigin, { signal: AbortSignal.timeout(1500) })).ok) {
      say(`\nRiwaq is ready at ${webOrigin}`);
      openBrowser(webOrigin);
      break;
    }
  } catch {
    // Not ready yet.
  }
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
