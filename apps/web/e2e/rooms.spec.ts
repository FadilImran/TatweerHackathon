import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.locator('#temp')).toBeVisible();
});

async function createConnectedRooms(page: Page) {
  await page.locator('.room-actions [data-action=edit]').click();
  await page.locator('#edit-form [name=name]').fill('Majlis');
  await page.locator('#edit-form [type=submit]').click();
  await page.locator('nav a[href$=rooms]').click();
  await page.locator('[data-action=new]').click();
  await page.locator('#edit-form [name=name]').fill('Study');
  await page.locator('#edit-form [type=submit]').click();
  await page.locator('nav a[href$=rooms]').click();
  await expect(page.locator('#room-list article')).toHaveCount(2);
}

test('room sides update the house and a room can be removed', async ({ page }) => {
  await createConnectedRooms(page);
  const plan = page.locator('.house-details svg');
  const old = await plan.getAttribute('viewBox');
  await page.locator('[data-room-side="1"]').selectOption('0');
  await expect(page.locator('[data-room-side="1"]')).toHaveValue('0');
  await expect(plan).not.toHaveAttribute('viewBox', old!);
  await page.getByRole('button', { name: 'Remove Study' }).click();
  await page.locator('#modal').getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.locator('#room-list article')).toHaveCount(1);
  await expect(page.locator('#house')).toHaveCount(0);
  await expect(page.locator('#figures .stat')).toHaveCount(4);
});

test('walk inside and follow a doorway to the other room', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await createConnectedRooms(page);
  await page.locator('#walk-home').click();
  await expect(page.locator('#walk-label strong')).toHaveText('Majlis');
  await page.locator('#walk-label [data-enter="1"]').click();
  await expect(page.locator('#walk-label strong')).toHaveText('Study');
  await page.locator('#walk-home').click();
  await expect(page.locator('#walk-label')).toHaveText('Drag to orbit');
});

test('export and import a room and reject an invalid file', async ({ page }) => {
  await page.locator('.room-actions [data-action=edit]').click();
  await page.locator('#edit-form [name=name]').fill('Exported majlis');
  await page.locator('#edit-form [type=submit]').click();
  await page.locator('.utilities [data-action=share]').click();
  const download = page.waitForEvent('download');
  await page.locator('#modal [data-action=download]').click();
  const file = await download;
  expect(file.suggestedFilename()).toBe('riwaq-room.json');
  const buffer = await readFile((await file.path())!);
  expect(JSON.parse(buffer.toString()).plan.name).toBe('Exported majlis');
  const input = page.locator('#import-file');
  await input.setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{bad'),
  });
  await expect(page.locator('#import-error')).toHaveText('Choose a valid Riwaq room file.');
  await input.setInputFiles({ name: file.suggestedFilename(), mimeType: 'application/json', buffer });
  await expect(page.locator('#dialog-title')).toHaveText('Import room');
  await expect(page.locator('#modal h3')).toHaveText('Exported majlis');
  await page.locator('#accept-room').click();
  await page.locator('nav a[href$=rooms]').click();
  await expect(page.locator('#room-list article')).toHaveCount(2);
});

test('quick locations, coordinate search and draggable map pin update the location', async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort());
  await page.route('**/v1/weather/archive?**', (route) => route.fulfill({ status: 503, json: {} }));
  await page.locator('.utilities [data-action=location]').click();
  const form = page.locator('#rates');
  await form.locator('[name=city]').selectOption({ label: 'Abu Dhabi' });
  await expect(page.locator('#point-name')).toContainText('Abu Dhabi');
  await page.locator('#save-pin').click();
  await expect(page.locator('#city')).toContainText('Abu Dhabi');
  await page.locator('.utilities [data-action=location]').click();
  await page.locator('#query').fill('24.45, 54.39');
  await page.locator('#query').press('Enter');
  const latitude = form.locator('[name=latitude]');
  await expect(latitude).toHaveValue('24.45');
  await expect(form.locator('[name=longitude]')).toHaveValue('54.39');
  const pin = page.locator('#site-map .leaflet-marker-icon');
  await pin.scrollIntoViewIfNeeded();
  const bounds = (await pin.boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 28, y - 18, { steps: 6 });
  await page.mouse.up();
  await expect(latitude).not.toHaveValue('24.45');
  await page.locator('#save-pin').click();
  await page.getByRole('button', { name: /Use Abu Dhabi weather/ }).click();
  await expect(page.locator('#city')).toContainText('nearby weather');
});

test('design site coordinates open the location picker at the requested pin', async ({ page }) => {
  await page.locator('nav a[href$=design]').click();
  const site = page.locator('#site-coords');
  await site.locator('[name=lat]').fill('24.45');
  await site.locator('[name=lon]').fill('54.39');
  await site.getByRole('button', { name: 'Analyse site' }).click();
  await expect(page.locator('#dialog-title')).toHaveText('Choose a building site');
  await expect(page.locator('#rates [name=latitude]')).toHaveValue('24.45');
  await expect(page.locator('#rates [name=longitude]')).toHaveValue('54.39');
});
