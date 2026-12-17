import { test, expect, type Page } from '@playwright/test';

const tool = (page: Page, id: string) => page.locator('[data-tool=' + id + ']');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(tool(page, 'annual')).toBeVisible();
});

test('monthly use selects a month in the studio impact panel', async ({ page }) => {
  await tool(page, 'annual').click();
  await page.locator('[data-month="0"]').click();
  await expect(page.locator('#month-detail h3')).toHaveText('Jan');
  await expect(page.locator('[data-period=month]')).toHaveAttribute('aria-pressed', 'true');
});

test('upgrade costs recalculate, and applying all changes the cooling plan', async ({ page }) => {
  const before = await page.locator('#figures').textContent();
  await tool(page, 'package').click();
  const metrics = page.locator('#package-metrics');
  const previous = await metrics.textContent();
  await page.locator('#cost-form input').first().fill('9000');
  await expect(metrics).not.toHaveText(previous!);
  await page.locator('#apply-all').click();
  await expect(page.locator('#modal')).not.toBeVisible();
  await expect(page.locator('#figures')).not.toHaveText(before!);
  await expect(page.locator('#undo')).toBeVisible();
});

test('solar sizing updates the panels and hourly profile', async ({ page }) => {
  await tool(page, 'solar').click();
  await page.locator('#solar-form [name=roofArea]').fill('0');
  await expect(page.locator('#solar-preview')).toContainText('0 × 450 W');
  await expect(page.getByRole('img', { name: 'Hourly profile' })).toBeVisible();
});

test('bill rates and a manually entered reading are reflected in the dialog', async ({ page }) => {
  await tool(page, 'billing').click();
  await page.locator('#tariffs [name=tariff]').fill('0.5');
  await page.getByRole('button', { name: 'Save rates' }).click();
  await expect(page.locator('#rate-preview')).toContainText('Saved');
  await page.locator('#bill-log [name=kwh]').fill('1234');
  await page.getByRole('button', { name: 'Log reading' }).click();
  await expect(page.locator('#bill-history')).toContainText('1,234 kWh');
  await page.locator('[data-reading="0"]').click();
  await expect(page.locator('#bill-history .saved-item')).toHaveCount(0);
});

test('heat and peaks recalculates the outage profile and toggles pre-cooling', async ({ page }) => {
  await tool(page, 'comfort').click();
  const notice = page.locator('#outage [role=alert]');
  const initial = await notice.textContent();
  await page.locator('#outage-config [name=initial]').fill('40');
  await expect(notice).not.toHaveText(initial!);
  await page.locator('#pre').click();
  await tool(page, 'comfort').click();
  await expect(page.locator('#pre')).toHaveText('Disable pre-cooling');
});

test('AC health previews and saves a filter condition', async ({ page }) => {
  await tool(page, 'service').click();
  await page.locator('#service-form [name=filter]').selectOption('blocked');
  await expect(page.locator('#efficiency')).toContainText('Arrange service and check the filter');
  await page.getByRole('button', { name: 'Save condition' }).click();
  await tool(page, 'service').click();
  await expect(page.locator('#service-form [name=filter]')).toHaveValue('blocked');
});

test('sun camera manual controls recalculate the direct heat preview', async ({ page }) => {
  await tool(page, 'sunpath').click();
  await page.locator('#bearing').fill('180');
  await expect(page.locator('#bearing-value')).toHaveText('180°');
  await page.locator('#tilt').fill('30');
  await expect(page.locator('#tilt-value')).toHaveText('30°');
  await expect(page.locator('#arcs path')).toHaveCount(3);
  await expect(page.locator('#direct-heat .metrics')).toHaveCount(2);
});

test('sun camera releases video and orientation tracking when leaving the page', async ({ page }) => {
  await page.evaluate(() => {
    const stream = new MediaStream();
    stream.getTracks = () => [
      {
        stop: () => document.body.setAttribute('data-camera-stopped', 'true'),
      } as MediaStreamTrack,
    ];
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => stream });
    // Some Chromium builds ask for motion-sensor permission, which headless runs never grant.
    // Grant it so the test behaves the same in every browser.
    Object.assign(DeviceOrientationEvent, { requestPermission: async () => 'granted' });
  });
  await tool(page, 'sunpath').click();
  const camera = page.locator('#use-camera');
  await camera.click();
  await expect(camera).toHaveText('Stop camera');
  await page.locator('#orientation').click();
  await expect(page.locator('#camera-status')).toContainText('Waiting for sensors');
  await page.evaluate(() =>
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 160, beta: 90 })),
  );
  await expect(page.locator('#bearing-value')).toHaveText('200°');
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 80, beta: 90 }));
  });
  await expect(page.locator('body')).toHaveAttribute('data-camera-stopped', 'true');
  await expect(camera).toHaveText('Start camera');
  await expect(page.locator('#bearing-value')).toHaveText('200°');
});

test('local advisor offers and applies a cooling scenario', async ({ page }) => {
  await tool(page, 'advisor').click();
  await page.locator('[data-quick="0"]').click();
  await expect(page.locator('#thread')).toContainText('26');
  await page.getByRole('button', { name: 'Apply this scenario' }).click();
  await expect(page.locator('#temp')).toHaveValue('26');
});

test('smart home connects to a bridge and reads a reference meter value', async ({ page }) => {
  await page.route('http://127.0.0.1:8981/**', async (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') {
      await route.fulfill({ status: 204, headers });
    } else {
      await route.fulfill({
        headers,
        json: route.request().url().endsWith('/meter') ? { kwh: 123, at: Date.now() } : {},
      });
    }
  });
  await tool(page, 'connect').click();
  await expect(page.locator('#meter')).toBeDisabled();
  await page.locator('#bridge-url').fill('http://127.0.0.1:8981');
  await page.locator('#pair-code').fill('example-pairing-key');
  await page.locator('#pair button').click();
  await expect(page.locator('#connection-status')).toContainText('Paired');
  await page.locator('#meter').click();
  await expect(page.locator('#meter-detail')).toContainText('123 kWh');
  await page.locator('#meter-reset').click();
  await expect(page.locator('#meter-detail')).toBeEmpty();
});

test('PDF report prints the current room plan', async ({ page }) => {
  await page.evaluate(() => {
    window.print = () => document.body.setAttribute('data-print-requested', 'true');
  });
  await tool(page, 'report').click();
  await expect(page.locator('#print-plan')).toContainText('Living room');
  await page.locator('#print-now').click();
  await expect(page.locator('body')).toHaveAttribute('data-print-requested', 'true');
  await expect(page.locator('#report-copy')).toContainText('Living room');
});
