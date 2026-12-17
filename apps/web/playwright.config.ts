import { defineConfig } from '@playwright/test';
// Set E2E_PORT_BASE (API = base+1, code lookup = base+2) and E2E_WEB_PORT to run suites side by side.
const base = Number(process.env.E2E_PORT_BASE || 3100);
const web = Number(process.env.E2E_WEB_PORT || 4173);
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: 'http://127.0.0.1:' + web,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH },
  },
  webServer: [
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
