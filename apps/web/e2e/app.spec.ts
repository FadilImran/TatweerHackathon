import { test, expect } from '@playwright/test';
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => console.error(e));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to Riwaq' })).toBeVisible();
  await expect(page.locator('#temp')).toHaveCount(0);
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.locator('#temp')).toBeVisible();
});
test('offline navigation works and guest edits clear on reload', async ({ page, context }) => {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.locator('[data-action=plus]').first().click();
  const temp = await page.locator('#temp').inputValue();
  expect(Number(temp)).toBe(24.5);
  await page.locator('nav a[href$="design"]').click();
  await expect(page.locator('.lab-heading')).toBeVisible();
  await page.locator('nav a[href$="rooms"]').click();
  await expect(page.locator('.room-card')).toHaveCount(1);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.locator('.room-card')).toBeVisible();
  await page.locator('nav a[href$="studio"]').click();
  await expect(page.locator('#temp')).toHaveValue('24');
  await page.locator('[data-tool=advisor]').click();
  await page.locator('#question').fill('Add shading');
  await page.locator('#question').press('Enter');
  await expect(page.locator('#thread')).not.toBeEmpty();
  const assets = await page.evaluate(async () => ({
    cache: (
      await Promise.all(
        (await caches.keys()).map(async (key) => (await (await caches.open(key)).keys()).map((r) => r.url)),
      )
    ).flat(),
  }));
  expect(assets.cache.some((u) => u.includes('vision.worker'))).toBeTruthy();
  expect(assets.cache.some((u) => u.includes('/v1/') || u.includes('/meter'))).toBeFalsy();
});
test('mobile Arabic navigation and account', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.language').click();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('nav')).toContainText('غرفي');
  await page.getByRole('button', { name: /الحساب/ }).click();
  await expect(page.locator('input[type=email]')).toBeVisible();
});
test('on-device segmentation caches the model after first use', async ({ page }) => {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.locator('[data-action=scan]').first().click();
  await page.locator('#media').setInputFiles('public/assets/living.png');
  await expect(page.locator('#dialog-title')).toHaveText('Review your scan', { timeout: 45000 });
  expect(await page.evaluate(async () => !!(await caches.match('/models/mobile-seg.onnx')))).toBeTruthy();
  await page.getByRole('button', { name: 'Create cooling plan' }).click();
  await expect(page.locator('#review-form')).toHaveCount(0);
  await expect(page.locator('[data-view]').first()).toBeVisible();
});

test('React cooling switches update the model and reset', async ({ page }) => {
  const toggle = page.locator('[data-upgrade=shade]');
  const before = await page.locator('#figures').textContent();
  await toggle.uncheck({ force: true });
  await expect(toggle).not.toBeChecked();
  await expect(page.locator('#figures')).not.toHaveText(before!);
  await page.locator('[data-action=reset]').click();
  await expect(page.locator('#temp')).toHaveValue('22');
});

test('bill OCR runs locally and caches both language files', async ({ page }) => {
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.locator('[data-tool=billing]').click();
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 900;
    c.height = 220;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = 'white';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.font = '50px sans-serif';
    ctx.fillStyle = 'black';
    ctx.fillText('Electricity   1250 kWh', 50, 120);
    return c.toDataURL().split(',')[1];
  });
  await page
    .locator('#bill-photo')
    .setInputFiles({ name: 'sample.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') });
  await expect(page.locator('#ocr-status')).toContainText('Suggested kWh', { timeout: 30000 });
  await expect(page.locator('#modal input[name=kwh]')).toHaveValue('1250');
  for (const lang of ['eng', 'ara'])
    expect(
      await page.evaluate(async (lang) => !!(await caches.match('/ocr/' + lang + '.traineddata.gz')), lang),
    ).toBe(true);
});
test('multiple manual rooms render a shared wall and preserve list navigation', async ({ page }) => {
  await page.locator('[data-action=edit]').first().click();
  await page.locator('#edit-form [type=submit]').click();
  await page.locator('nav a[href$="rooms"]').click();
  await page.locator('[data-action=new]').click();
  await page.locator('#edit-form [name=name]').fill('Study');
  await page.locator('#edit-form [type=submit]').click();
  await expect(page.locator('.room-title')).toContainText('Study');
  await page.locator('nav a[href$="rooms"]').click();
  await expect(page.locator('.room-card')).toHaveCount(2);
  await expect(page.locator('#house')).toContainText('shared walls');
  await page.locator('.room-card').first().locator('.room-thumb').click();
  await expect(page.locator('.room-title')).toContainText('Living room');
});
