import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/design');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.getByRole('heading', { name: 'Building design lab' })).toBeVisible();
});

test('design survey samples an uploaded image and keeps it available for review', async ({ page }) => {
  await page.locator('.inputs-strip [data-lab=site]').click();
  await expect(page.locator('#dialog-title')).toHaveText('Site survey');
  await page.locator('#lab-files').setInputFiles('public/assets/living.png');
  await expect(page.locator('#dialog-title')).toHaveText('Review site scan', { timeout: 45000 });
  await expect(page.getByAltText('Sampled view')).toHaveCount(1);
  await page.locator('#use-scan').click();
  await expect(page.locator('.inputs-strip [data-lab=site]')).toContainText('Review site scan');
  await page.locator('.inputs-strip [data-lab=site]').click();
  await expect(page.getByAltText('Scan preview')).toBeVisible();
});

test('orientation comparison updates the front and marks the selected direction', async ({ page }) => {
  const choices = page.locator('#rotation button');
  await expect(choices).toHaveCount(4);
  const north = page.locator('[data-lab=face0]');
  await north.click();
  await expect(north).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#lab-fields [name=facing]')).toHaveValue('0');
  await expect(page.locator('#area')).toContainText('North front');
});

test('design edits are saved as alternatives, can be loaded, and can be removed', async ({ page }) => {
  const width = page.locator('#lab-fields [name=width]');
  await width.fill('20');
  await page.locator('.lab-heading [data-lab=save]').click();
  await page.locator('#name-design [name=title]').fill('Wide villa');
  await page.locator('#name-design [type=submit], #name-design .primary').click();
  await expect(page.locator('#saved')).toContainText('Wide villa');
  await width.fill('16');
  await page.locator('#saved [data-lab=load0]').click();
  await expect(width).toHaveValue('20');
  await page.locator('#saved [data-lab=remove0]').click();
  await page.locator('#modal').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.locator('#saved')).not.toContainText('Wide villa');
  await expect(width).toHaveValue('20');
});

test('design sun and shadow controls update the preview time', async ({ page }) => {
  await page.locator('nav a[href$="studio"]').click();
  await expect(page.locator('#room-canvas')).toBeVisible();
  await page.locator('nav a[href$="design"]').click();
  const preview = page.locator('#lab-canvas');
  await expect(preview).toBeVisible();
  await expect
    .poll(() => preview.evaluate((host) => !!host.querySelector('canvas') || !!host.textContent))
    .toBe(true);
  const canvas = preview.locator('canvas');
  if (await canvas.count()) {
    const snapshot = () => canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL());
    const original = await snapshot();
    await page.getByRole('button', { name: 'Rotate view' }).click();
    await expect.poll(snapshot).not.toBe(original);
  }
  const before = await page.locator('#sun-hour').textContent();
  await page.locator('#sun-time').fill('9.5');
  await expect(page.locator('#sun-hour')).not.toHaveText(before ?? '');
  await page.locator('#sun-date').fill('2024-06-21');
  await expect(page.locator('#sun-date')).toHaveValue('2024-06-21');
});
