import { test, expect, type Page } from '@playwright/test';

// Pins down the in-app room recorder (Phase 2d of the React migration). Chromium's fake
// camera supplies a test pattern so recording, preview, retake and clean-up can run headless.
test.use({
  permissions: ['camera'],
  launchOptions: {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  },
});
const title = (page: Page) => page.locator('#dialog-title');
const modal = (page: Page) => page.locator('#modal');

async function enter(page: Page) {
  page.on('pageerror', (e) => console.error(e));
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.locator('#temp')).toBeVisible();
}

test.describe('in-app recorder with a camera', () => {
  test.beforeEach(async ({ page }) => enter(page));

  test('records, previews, retakes and stops the camera on close', async ({ page }) => {
    await page.locator('.room-actions [data-action=scan]').first().click();
    await modal(page).getByRole('button', { name: 'Record in app' }).click();
    await expect(title(page)).toHaveText('Record a room');
    await expect(modal(page)).toHaveClass(/recorder/);
    await expect(page.locator('#capture-status')).toHaveText(
      'The camera records video only. Your footage stays on this device.',
    );
    await modal(page).getByRole('button', { name: 'Open camera' }).click();
    await expect(page.locator('#record-clip')).toBeVisible();
    await expect(page.locator('#lens')).toHaveClass('ready');
    await expect(page.locator('#start-lens')).toBeHidden();
    await expect(page.locator('#capture-alternatives')).toBeHidden();
    await page.locator('#record-clip').click();
    await expect(page.locator('#lens')).toHaveClass('recording');
    await expect(page.locator('#timer')).toHaveText('00:01', { timeout: 4000 });
    await page.locator('#stop-clip').click();
    await expect(page.locator('#lens')).toHaveClass('preview');
    await expect(page.locator('#capture-status')).toHaveText(
      'Review the video. After analysis you can adjust the dimensions and layout.',
    );
    await expect(page.locator('#analyse-clip')).toHaveText('Build my room');
    await page.locator('#retake').click();
    await expect(page.locator('#start-lens')).toBeVisible();
    await modal(page).getByRole('button', { name: 'Open camera' }).click();
    await expect(page.locator('#record-clip')).toBeVisible();
    // Keep a handle on the camera stream, then check every track ends once the dialog closes.
    const stream = await page.evaluateHandle(
      () => document.querySelector<HTMLVideoElement>('#live')!.srcObject as MediaStream,
    );
    const live = () => stream.evaluate((s) => s.getTracks().some((t) => t.readyState === 'live'));
    expect(await live()).toBe(true);
    await page.keyboard.press('Escape');
    await expect(modal(page)).not.toHaveAttribute('open');
    await expect.poll(live, { timeout: 2000 }).toBe(false);
  });
});

test.describe('in-app recorder without a camera', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'mediaDevices', {
        value: { getUserMedia: () => Promise.reject(new Error('Permission denied')) },
      });
    });
    await enter(page);
  });

  test('falls back to the phone camera and upload options', async ({ page }) => {
    await page.locator('.room-actions [data-action=scan]').first().click();
    await modal(page).getByRole('button', { name: 'Record in app' }).click();
    await modal(page).getByRole('button', { name: 'Open camera' }).click();
    await expect(page.locator('#capture-status')).toContainText('couldn’t open the recorder');
    await expect(page.locator('#lens')).toBeHidden();
    await expect(page.locator('#capture-alternatives')).toBeVisible();
    await expect(page.locator('#native-video')).toHaveAttribute('accept', 'video/*');
    await modal(page).getByRole('button', { name: 'Upload a file' }).click();
    await expect(title(page)).toHaveText('Scan your space');
  });
});
