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
