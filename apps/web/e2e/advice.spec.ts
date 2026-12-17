import { test, expect, type Page } from '@playwright/test';

// Pins down the room advice, cooling schedule and in-app recorder (Phase 2d of the React
// migration) so the conversion can be checked against the original behaviour.
const title = (page: Page) => page.locator('#dialog-title');
const modal = (page: Page) => page.locator('#modal');

async function enter(page: Page) {
  page.on('pageerror', (e) => console.error(e));
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.locator('#temp')).toBeVisible();
}

/** A 24-hour forecast in the shape the API returns from Open-Meteo. */
function forecast(date: string) {
  const hours = Array.from({ length: 24 }, (_, h) => h);
  return {
    hourly: {
      time: hours.map((h) => `${date}T${String(h).padStart(2, '0')}:00`),
      temperature_2m: hours.map((h) => (h < 6 ? 18 : 38)),
      relative_humidity_2m: hours.map(() => 40),
      direct_normal_irradiance: hours.map((h) => (h > 6 && h < 18 ? 700 : 0)),
      diffuse_radiation: hours.map((h) => (h > 6 && h < 18 ? 120 : 0)),
    },
    utc_offset_seconds: 14400,
  };
}

test.describe('room advice and schedule', () => {
  test.beforeEach(async ({ page }) => {
    // The schedule shows today's date in the 2024 archive, so pin a hot July day.
    await page.clock.setFixedTime(new Date('2026-07-15T12:00:00+04:00'));
    await enter(page);
  });

  test('recommendations recalculate after applying, link to costs and equipment, and undo', async ({
    page,
  }) => {
    await page.locator('.rec-button[data-action=recommend]').click();
    await expect(title(page)).toHaveText('Your cooling plan');
    await expect(modal(page)).toContainText('Ranked by annual electricity savings');
    await expect(modal(page)).toContainText('Condensate recovery');
    const suggestions = modal(page).locator('.suggestion');
    const count = await suggestions.count();
    expect(count).toBeGreaterThan(0);
    const first = (await suggestions.first().locator('strong').textContent())!;
    await suggestions.first().getByRole('button', { name: 'Apply' }).click();
    await expect(title(page)).toHaveText('Your cooling plan');
    await expect(modal(page).locator('.suggestion strong', { hasText: first })).toHaveCount(0);
    await expect(suggestions).toHaveCount(count - 1);
    await modal(page).getByRole('button', { name: 'Undo' }).click();
    await expect(modal(page)).not.toHaveAttribute('open');
    await expect(page.locator('#undo')).toBeHidden();

    await page.locator('.rec-button[data-action=recommend]').click();
    await expect(suggestions).toHaveCount(count);
    await modal(page).getByRole('button', { name: 'Costs & apply all' }).click();
    await expect(title(page)).toHaveText('Upgrade costs');
    await page.keyboard.press('Escape');

    await page.locator('.rec-button[data-action=recommend]').click();
    await modal(page).getByRole('button', { name: 'Equipment & placement' }).click();
    await expect(title(page)).toHaveText('Equipment & placement');
    await expect(modal(page).locator('.notice')).toContainText('BTU/h');
    await expect(modal(page)).toContainText('Before buying');
    await modal(page).getByRole('button', { name: 'Edit details' }).click();
    await expect(title(page)).toHaveText('Edit room');
  });

  test('cooling schedule follows the room and loads a forecast', async ({ page }) => {
    const schedule = page.locator('#schedule');
    await expect(schedule.locator('h2')).toHaveText('Cooling schedule');
    await expect(schedule.locator('.sub').first()).toContainText('Historical day');
    expect(await schedule.locator('.day-box').count()).toBeGreaterThan(0);
    await expect(schedule).toContainText('Cool to 24°C');
    await page.locator('[data-action=plus]').click();
    await expect(schedule).toContainText('Cool to 24.5°C');

    await page.route('**/v1/weather/forecast**', (route) => route.fulfill({ status: 503, body: '' }));
    await schedule.getByRole('button', { name: 'Use today’s weather' }).click();
    await expect(page.locator('#weather-status')).toHaveText(
      'Forecast unavailable. Showing the last available schedule.',
    );
    await expect(schedule.locator('.sub').first()).toContainText('Historical day');

    await page.unroute('**/v1/weather/forecast**');
    await page.route('**/v1/weather/forecast**', (route) => route.fulfill({ json: forecast('2026-07-15') }));
    await schedule.getByRole('button', { name: 'Use today’s weather' }).click();
    await expect(schedule.locator('.sub').first()).toContainText('Forecast for 2026-07-15');
    await expect(schedule.getByRole('button', { name: 'Refresh forecast' })).toBeVisible();
    await expect(schedule).toContainText('38°C');
    await expect(page.locator('#weather-status')).toHaveText('');
  });
});
