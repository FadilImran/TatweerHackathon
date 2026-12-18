import { test, expect } from '@playwright/test';

// The guided demo tour (GitHub Pages and the footer "Demo tour"): every step highlights a real
// element, moves to the right page, and the tour can go back and finish.
test('the demo tour walks through every feature and finishes', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?tour');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  const card = page.locator('.tour-card');
  const title = page.locator('#tour-title');
  await expect(title).toHaveText('Welcome to Riwaq');
  await expect(page.locator('.tour-dim')).toBeVisible();
  await card.getByRole('button', { name: 'Start the tour' }).click();

  const expected: [string, RegExp][] = [
    ['Your room, in 3D', /^\/(studio)?$/],
    ['Scan your own room', /^\/(studio)?$/],
    ['Change one thing at a time', /^\/(studio)?$/],
    ['See the impact', /^\/(studio)?$/],
    ['Get a ranked plan', /^\/(studio)?$/],
    ['Right-size the AC', /^\/(studio)?$/],
    ['A daily cooling schedule', /^\/(studio)?$/],
    ['More tools', /^\/(studio)?$/],
    ['The whole home', /^\/rooms$/],
    ['Design before you build', /^\/design$/],
    ['In Arabic and English', /^\/design$/],
    // The full system adds a stop on accounts; the GitHub Pages guest demo has none.
    ['Save and sync your projects', /^\/design$/],
  ];
  for (const [i, [heading, path]] of expected.entries()) {
    await expect(title).toHaveText(heading);
    await expect(card.locator('.tour-count')).toHaveText(`${i + 1} of ${expected.length}`);
    await expect.poll(() => new URL(page.url()).pathname).toMatch(path);
    // The accounts stop is a centred card; every other stop highlights an element.
    await expect(
      page.locator(heading === 'Save and sync your projects' ? '.tour-dim' : '.tour-spot'),
    ).toBeVisible();
    if (i === 3) {
      await card.getByRole('button', { name: 'Back' }).click();
      await expect(title).toHaveText(expected[2][0]);
      await card.getByRole('button', { name: 'Next' }).click();
      await expect(title).toHaveText(heading);
    }
    await card.getByRole('button', { name: 'Next' }).click();
  }
  await expect(title).toHaveText('That’s Riwaq');
  // A guest on the full system is invited to create an account on the sign-in page.
  await expect(card.getByText('Create a free account to keep your projects', { exact: false })).toBeVisible();
  await expect(card.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/');
  await card.getByRole('button', { name: 'Start exploring' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.locator('#temp')).toBeVisible();

  await page.locator('.credits [data-action=demo-tour]').click();
  await expect(title).toHaveText('Welcome to Riwaq');
  await card.getByRole('button', { name: 'Close the tour' }).click();
  await expect(card).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the sign-in page offers the guided tour as a guest', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Sign in to Riwaq' })).toBeVisible();
  await page.getByRole('button', { name: 'Take the guided tour' }).click();
  await expect(page.locator('#tour-title')).toHaveText('Welcome to Riwaq');
  await expect(page.locator('#temp')).toBeVisible();
});
