import { test, expect } from '@playwright/test';

test('the welcome page lets guests open a camera link without the API', async ({ page }) => {
  await page.route('**/v1/auth/**', (route) => route.abort());
  await page.goto('/#record');
  await expect(page.getByRole('heading', { name: 'Sign in to Riwaq' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.getByRole('heading', { name: 'Record a room' })).toBeVisible();
});
