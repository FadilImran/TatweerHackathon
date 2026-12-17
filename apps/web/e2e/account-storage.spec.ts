import { test, expect, type Page } from '@playwright/test';

const password = 'local-test-password';

async function passwordForm(page: Page, username: string, register: boolean) {
  await page.goto('/');
  await page
    .getByRole('button', { name: register ? 'Create account' : 'Username and password' })
    .first()
    .click();
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page
    .locator('form')
    .getByRole('button', { name: register ? 'Create account' : 'Sign in', exact: true })
    .click();
  await expect(page.locator('#temp')).toBeVisible();
}

test('password accounts recover autosaved projects and can delete projects and chat history', async ({
  page,
}) => {
  const username = 'resident_' + Date.now();
  await passwordForm(page, username, true);
  const save = page.waitForResponse((r) => r.url().endsWith('/v1/sync') && r.ok());
  await page.locator('[data-action=plus]').click();
  await save;
  await page.locator('[data-tool=advisor]').click();
  const savedChat = page.waitForResponse((r) => r.url().endsWith('/v1/chat/history/local') && r.ok());
  await page.locator('#question').fill('What if I set 26°C?');
  await page.locator('#question').press('Enter');
  await savedChat;
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Account & sync' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to Riwaq' })).toBeVisible();
  await expect(page.locator('#temp')).toHaveCount(0);
  await passwordForm(page, username, false);
  await expect(page.locator('#temp')).toHaveValue('24.5');
  await page.getByRole('button', { name: 'Account & sync' }).click();
  await page.getByText('Chat history', { exact: true }).click();
  await expect(page.getByText('What if I set 26°C?', { exact: true })).toBeVisible();
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByLabel(/Select chat/).check();
  await page.getByRole('button', { name: 'Delete selected chats' }).click();
  await expect(page.getByText('No saved chats yet.')).toBeVisible();
  await page.getByLabel('Select My home', { exact: true }).check();
  await page.getByRole('button', { name: 'Delete selected projects' }).click();
  await expect(page.getByLabel('Select My home', { exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('#temp')).toHaveValue('24');
});

test('a signed-in scan keeps an image-free 3D twin across reloads', async ({ page }) => {
  await passwordForm(page, 'twin_' + Date.now(), true);
  await page.locator('.room-actions [data-action=scan]').first().click();
  await page.locator('#media').setInputFiles('public/assets/living.png');
  await expect(page.locator('#dialog-title')).toHaveText('Review your scan', { timeout: 45000 });
  const saved = page.waitForRequest(
    (r) =>
      r.url().endsWith('/v1/sync') &&
      r.method() === 'POST' &&
      /"twins":\{"[0-9a-f-]{36}"/.test(r.postData() ?? ''),
  );
  await page.getByRole('button', { name: 'Create cooling plan' }).click();
  const body = (await saved).postData() ?? '';
  // The account receives the layout as numbers and labels only: no image data of any kind.
  expect(body).toContain('"twins"');
  expect(body).not.toMatch(/data:image|blob:|"image"|"strips"|"views"/);
  await expect(page.locator('.eyebrow').first()).toHaveText(
    'Your room scan · 3D layout saved, no images kept',
  );
  await page.locator('[data-action=refine]').click();
  const objects = await page.locator('#modal fieldset.object-row').count();
  expect(objects).toBeGreaterThan(0);
  await page.keyboard.press('Escape');

  await page.reload();
  await expect(page.locator('#temp')).toBeVisible();
  await expect(page.locator('.eyebrow').first()).toHaveText(
    'Your room scan · 3D layout saved, no images kept',
  );
  await expect(page.locator('#room-canvas, .canvas-viewport').first()).toBeVisible();
  // Photo-based views need the images, which were never stored.
  for (const view of ['inside', 'photo', 'walk'])
    await expect(page.locator(`[data-view=${view}]`)).toHaveCount(0);
  await page.locator('[data-action=refine]').click();
  await expect(page.locator('#modal fieldset.object-row')).toHaveCount(objects);
});
