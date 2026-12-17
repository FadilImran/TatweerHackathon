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
  ];
  for (const [i, [heading, path]] of expected.entries()) {
    await expect(title).toHaveText(heading);
    await expect(card.locator('.tour-count')).toHaveText(`${i + 1} of ${expected.length}`);
    await expect.poll(() => new URL(page.url()).pathname).toMatch(path);
    await expect(page.locator('.tour-spot')).toBeVisible();
    if (i === 3) {
      await card.getByRole('button', { name: 'Back' }).click();
      await expect(title).toHaveText(expected[2][0]);
      await card.getByRole('button', { name: 'Next' }).click();
      await expect(title).toHaveText(heading);
    }
    await card.getByRole('button', { name: 'Next' }).click();
  }
  await expect(title).toHaveText('That’s Riwaq');
  await expect(card.getByRole('link', { name: 'Get the full system' })).toHaveAttribute(
    'href',
    /github\.com/,
  );
  await card.getByRole('button', { name: 'Start exploring' }).click();
  await expect(card).toHaveCount(0);
  await expect(page.locator('#temp')).toBeVisible();

  await page.locator('.credits [data-action=demo-tour]').click();
  await expect(title).toHaveText('Welcome to Riwaq');
  await card.getByRole('button', { name: 'Close the tour' }).click();
  await expect(card).toHaveCount(0);
  expect(errors).toEqual([]);
});
