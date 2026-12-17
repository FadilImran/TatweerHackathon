import { test, expect, type Page } from '@playwright/test';
async function signIn(page: Page) {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to Riwaq' })).toBeVisible();
  await page.locator('input[type=email]').fill('test@example.com');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.locator('[name=code]')).toBeVisible();
  const otp = await (
    await page.request.get(`http://127.0.0.1:${Number(process.env.E2E_PORT_BASE || 3100) + 2}/code`)
  ).text();
  await page.locator('[name=code]').fill(otp);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#temp')).toBeVisible();
}
test('offline queue and conflict recovery across two browser sessions', async ({ page, browser }) => {
  await signIn(page);
  const saved = page.waitForResponse((response) => response.url().endsWith('/v1/sync') && response.ok());
  await page.locator('[data-action=plus]').click();
  await saved;
  const second = await browser.newPage();
  await signIn(second);
  await expect(second.locator('#temp')).toHaveValue('24.5');
  await second.context().setOffline(true);
  await second.locator('[data-action=minus]').click();
  await expect(second.locator('#temp')).toHaveValue('24');
  const updated = page.waitForResponse((r) => r.url().endsWith('/v1/sync') && r.status() === 200);
  await page.locator('[data-action=plus]').click();
  await updated;
  await second.context().setOffline(false);
  await second.getByRole('button', { name: /Account & sync/ }).click();
  await second.getByRole('button', { name: 'Keep server' }).click();
  await second.keyboard.press('Escape');
  await expect(second.locator('#temp')).toHaveValue('25');
  await second.close();
});
