import { test, expect, type Locator, type Page } from '@playwright/test';

const password = 'local-test-password';
const codeUrl = `http://127.0.0.1:${Number(process.env.E2E_PORT_BASE || 3100) + 2}/code`;

async function latestCode(page: Page) {
  return (await page.request.get(codeUrl)).text();
}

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

async function emailForm(page: Page, email: string) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to Riwaq' })).toBeVisible();
  await page.locator('input[type=email]').fill(email);
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.locator('[name=code]')).toBeVisible();
  await page.locator('[name=code]').fill(await latestCode(page));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#temp')).toBeVisible();
}

async function openProfile(page: Page) {
  await page.locator('.greeting').click();
  const panel = page.locator('.profile-panel');
  await expect(panel).toBeVisible();
  return panel;
}

/** The account-details value that reads exactly `text`. */
function detail(panel: Locator, text: string) {
  return panel
    .locator('dd')
    .filter({ hasText: new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') });
}

async function signOut(page: Page) {
  await page.locator('.profile-panel').getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to Riwaq' })).toBeVisible();
}

test('a password account adds an email and then signs in with an email code', async ({ page }) => {
  const stamp = Date.now();
  const username = 'linker_' + stamp;
  const email = `linker_${stamp}@example.com`;
  await passwordForm(page, username, true);

  let panel = await openProfile(page);
  await expect(panel.getByRole('button', { name: 'Set username and password' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Add email' }).click();
  await panel.getByLabel('Email', { exact: true }).fill(email);
  await panel.getByRole('button', { name: 'Send code' }).click();
  await expect(panel.getByText('Enter the 6-digit code we sent to your email.')).toBeVisible();
  await panel.getByLabel('Six-digit code').fill(await latestCode(page));
  await panel.getByRole('button', { name: 'Add email' }).click();
  await expect(
    panel.getByText('Email added. You can now sign in with a code sent to this email.'),
  ).toBeVisible();
  await expect(detail(panel, email)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Add email' })).toHaveCount(0);
  await signOut(page);

  await emailForm(page, email);
  panel = await openProfile(page);
  await expect(detail(panel, username)).toBeVisible();
  await expect(detail(panel, email)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Add email' })).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Set username and password' })).toHaveCount(0);
});

test('an email account sets a username and password and then signs in with them', async ({ page }) => {
  const stamp = Date.now();
  const username = 'mailer_' + stamp;
  const email = `mailer_${stamp}@example.com`;
  await emailForm(page, email);

  let panel = await openProfile(page);
  await expect(panel.getByRole('button', { name: 'Add email' })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Set username and password' }).click();
  await panel.getByLabel('Username', { exact: true }).fill(username);
  await panel.getByLabel('Password', { exact: true }).fill(password);
  await panel.getByRole('button', { name: 'Save' }).click();
  await expect(
    panel.getByText('Username and password saved. You can now sign in with either method.'),
  ).toBeVisible();
  await expect(detail(panel, username)).toBeVisible();
  await signOut(page);

  await passwordForm(page, username, false);
  panel = await openProfile(page);
  await expect(detail(panel, email)).toBeVisible();
  await expect(detail(panel, username)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Set username and password' })).toHaveCount(0);
});

test('an account can be deleted from the profile panel after confirming', async ({ page }) => {
  await passwordForm(page, 'delete_me', true);
  let panel = await openProfile(page);
  await panel.getByRole('button', { name: 'Delete account' }).click();
  await expect(panel.getByText('It cannot be undone.', { exact: false })).toBeVisible();
  // Cancel keeps the account.
  await panel.getByRole('button', { name: 'Cancel' }).click();
  await expect(panel.getByText('It cannot be undone.', { exact: false })).toHaveCount(0);
  await panel.getByRole('button', { name: 'Delete account' }).click();
  await panel.locator('.profile-delete').getByRole('button', { name: 'Delete account' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in to Riwaq' })).toBeVisible();
  // The account is gone: its username and password no longer sign in.
  await page.getByRole('button', { name: 'Username and password' }).first().click();
  await page.getByLabel('Username', { exact: true }).fill('delete_me');
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.locator('form').getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.locator('#temp')).toHaveCount(0);
  panel = page.locator('.profile-panel');
  await expect(panel).toHaveCount(0);
});
