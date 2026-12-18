import { defineConfig } from '@playwright/test';
// Set E2E_PORT_BASE (API = base+1, code lookup = base+2) and E2E_WEB_PORT to run suites side by side.
const base = Number(process.env.E2E_PORT_BASE || 3100);
const web = Number(process.env.E2E_WEB_PORT || 4173);
// Set E2E_BASE_URL to test a running server, such as a production build, instead of starting the fixtures.
const external = process.env.E2E_BASE_URL;
const selfSigned = process.env.E2E_IGNORE_HTTPS_ERRORS === 'true';
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: external || 'http://127.0.0.1:' + web,
    // For a local HTTPS proxy with a self-signed certificate. Never set it for the live site.
    ignoreHTTPSErrors: selfSigned,
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
      // The service worker refuses an untrusted certificate even when ignoreHTTPSErrors is set.
      args: selfSigned ? ['--ignore-certificate-errors'] : [],
    },
  },
  webServer: external
    ? undefined
    : [
        {
          command: 'node --import tsx ../api/test/browser.ts',
          url: `http://127.0.0.1:${base + 1}/v1/health`,
          reuseExistingServer: false,
        },
        {
          env: { RIWAQ_TEST_API: '1' },
          command: `node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${web} --strictPort`,
          url: 'http://127.0.0.1:' + web,
          reuseExistingServer: false,
        },
      ],
});
