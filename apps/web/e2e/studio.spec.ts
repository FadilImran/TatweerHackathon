import { test, expect, type Page } from '@playwright/test';

// Pins down studio behaviour (dialogs, views, period switch, guide, undo) so the
// React migration of app/studio.js can be checked against the original.
const title = (page: Page) => page.locator('#dialog-title');
const modal = (page: Page) => page.locator('#modal');

test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => console.error(e));
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.locator('#temp')).toBeVisible();
});

test('edit room saves changes and shows validation errors', async ({ page }) => {
  await page.locator('[data-action=edit]').first().click();
  await expect(title(page)).toHaveText('Edit room');
  const form = page.locator('#edit-form');
  await form.locator('[name=glass]').fill('30');
  await form.locator('[type=submit]').click();
  await expect(form.locator('.error')).toHaveText('Window area exceeds the width × height of the main wall.');
  await expect(modal(page)).toHaveAttribute('open', '');
  await form.locator('[name=glass]').fill('5');
  await form.locator('[name=name]').fill('Majlis');
  await form.locator('[name=people]').fill('1');
  await form.locator('[type=submit]').click();
  await expect(modal(page)).not.toHaveAttribute('open');
  await expect(page.locator('.room-title')).toContainText('Majlis');
  await expect(page.locator('#metadata')).toContainText('1 person');
  await expect(page.locator('.room-actions [data-action=edit]')).toHaveText('Edit room');
});

test('cancel and close buttons dismiss the edit dialog without saving', async ({ page }) => {
  await page.locator('[data-action=edit]').first().click();
  await page.locator('#edit-form [name=name]').fill('Ignored');
  await page.locator('#modal').getByRole('button', { name: 'Cancel' }).click();
  await expect(modal(page)).not.toHaveAttribute('open');
  await expect(page.locator('.room-title')).toContainText('Living room');
  await page.locator('[data-action=edit]').first().click();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await expect(modal(page)).not.toHaveAttribute('open');
});

test('add a room manually and switch rooms with the chooser', async ({ page }) => {
  await page.locator('.room-title').click();
  await expect(title(page)).toHaveText('Choose a room');
  await expect(modal(page).locator('.option')).toHaveCount(1);
  await modal(page).getByRole('button', { name: 'Add manually' }).click();
  await expect(title(page)).toHaveText('Add a room');
  await page.locator('#edit-form [name=name]').fill('Study');
  await page.locator('#edit-form [type=submit]').click();
  await expect(page.locator('.room-title')).toContainText('Study');
  await expect(page.locator('.eyebrow').first()).toHaveText('Your cooling plan');
  await page.locator('.room-title').click();
  await expect(modal(page).locator('.option')).toHaveCount(1);
  await page.locator('.room-title').press('Escape');
  await page.locator('nav a[href$="rooms"]').click();
  await page.locator('[data-action=new]').click();
  await page.locator('#edit-form [name=name]').fill('Bedroom');
  await page.locator('#edit-form [type=submit]').click();
  await expect(page.locator('.room-title')).toContainText('Bedroom');
  await page.locator('.room-title').click();
  await expect(modal(page).locator('.option')).toHaveCount(2);
  await modal(page).locator('.option', { hasText: 'Study' }).click();
  await expect(modal(page)).not.toHaveAttribute('open');
  await expect(page.locator('.room-title')).toContainText('Study');
});

test('period switch changes the impact figures and mobile bar', async ({ page }) => {
  const figures = page.locator('#figures');
  await expect(page.locator('[data-period=year]')).toHaveAttribute('aria-pressed', 'true');
  const yearly = await figures.textContent();
  await page.locator('[data-period=day]').click();
  await expect(page.locator('[data-period=day]')).toHaveAttribute('aria-pressed', 'true');
  await expect(figures).not.toHaveText(yearly!);
  const daily = await figures.textContent();
  await expect(page.locator('#mobile-impact')).toContainText('Daily');
  await page.locator('[data-period=month]').click();
  await expect(page.locator('[data-period=month]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-period=month]')).not.toHaveText('Monthly');
  await expect(figures).not.toHaveText(daily!);
  await expect(page.locator('#mobile-impact')).toContainText('Monthly');
  await expect(page.locator('#equiv')).toContainText('tree-years');
  await page.locator('[data-period=year]').click();
  await expect(figures).toHaveText(yearly!);
});

test('plan view shows the floor plan and rotates it', async ({ page }) => {
  await page.locator('[data-view=plan]').click();
  await expect(page.locator('[data-view=plan]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#visual')).toHaveClass(/blueprint/);
  const plan = page.locator('#drawing svg');
  await expect(plan).toHaveAttribute('aria-label', /facing West/);
  await page.locator('[data-action=rotate]').click();
  await expect(page.locator('#drawing svg')).toHaveAttribute('aria-label', /facing North/);
  await expect(page.locator('#metadata')).toContainText('North facing');
  await page.locator('[data-view=demo]').click();
  await expect(page.locator('#visual img')).toHaveAttribute('alt', 'Example room illustration');
  await page.locator('[data-view=room]').click();
  await expect(page.locator('#room-canvas')).toBeVisible();
  await expect(page.locator('.daylight')).toBeVisible();
});

test('expand and close the visual', async ({ page }) => {
  await page.locator('#visual [data-action=expand]').click();
  await expect(page.locator('#visual')).toHaveClass(/expanded/);
  await expect(page.locator('body')).toHaveClass(/expanded-view/);
  await expect(page.locator('#visual .expand')).toHaveAttribute('aria-label', 'Close expanded view');
  await page.keyboard.press('Escape');
  await expect(page.locator('#visual')).not.toHaveClass(/expanded/);
  await expect(page.locator('body')).not.toHaveClass(/expanded-view/);
  await page.locator('#visual [data-action=expand]').click();
  await page.locator('[data-view=plan]').click();
  await expect(page.locator('#visual')).toHaveClass(/expanded/);
  await page.locator('#visual .expand').click();
  await expect(page.locator('#visual')).not.toHaveClass(/expanded/);
});

test('undo restores the plan after a reset and baseline can be replaced', async ({ page }) => {
  await expect(page.locator('#undo')).toBeHidden();
  await page.locator('[data-action=plus]').click();
  await expect(page.locator('#temp')).toHaveValue('24.5');
  await page.locator('[data-action=reset]').click();
  await expect(page.locator('#temp')).toHaveValue('22');
  await expect(page.locator('#toast')).toHaveText('Baseline restored.');
  await expect(page.locator('#undo')).toBeVisible();
  await page.locator('#undo').click();
  await expect(page.locator('#temp')).toHaveValue('24.5');
  await expect(page.locator('#undo')).toBeHidden();
  await expect(page.locator('#toast')).toHaveText('Last change undone.');
  await expect(page.locator('#reference')).toContainText('Baseline · 22°C');
  await page.locator('[data-action=baseline]').click();
  await expect(title(page)).toHaveText('Replace baseline?');
  await modal(page).getByRole('button', { name: 'Set baseline' }).click();
  await expect(modal(page)).not.toHaveAttribute('open');
  await expect(page.locator('#reference')).toContainText('Baseline · 24.5°C');
  await expect(page.locator('#figures')).toContainText('Same as baseline');
});

test('help dialog opens from the header and closes with Escape and backdrop', async ({ page }) => {
  await page.locator('.utilities [data-action=help]').click();
  await expect(title(page)).toHaveText('How we calculate impact');
  await expect(modal(page)).toContainText('Your yearly estimate');
  await page.keyboard.press('Escape');
  await expect(modal(page)).not.toHaveAttribute('open');
  await page.locator('.impact-note [data-action=help]').click();
  await expect(title(page)).toHaveText('How we calculate impact');
  await page.mouse.click(5, 5);
  await expect(modal(page)).not.toHaveAttribute('open');
  await page.locator('.utilities [data-action=help]').click();
  await modal(page).getByRole('button', { name: 'Edit location & rates' }).click();
  await expect(title(page)).toHaveText('Location & rates');
});

test('first-run guide advances and can be skipped', async ({ page }) => {
  const guide = page.locator('.guide');
  await expect(guide).toContainText('1 / 3');
  await expect(guide).toContainText('Confirm your location');
  await guide.getByRole('button', { name: 'Next' }).click();
  await expect(guide).toContainText('2 / 3');
  await expect(guide).toContainText('Add or scan a room');
  await expect(guide.locator('[data-action=new]')).toBeVisible();
  await guide.getByRole('button', { name: 'Next' }).click();
  await expect(guide).toContainText('Compare your savings');
  await expect(guide.getByRole('button', { name: 'Finish' })).toBeVisible();
  await guide.getByRole('button', { name: 'Skip guide' }).click();
  await expect(guide).toHaveCount(0);
  await page.getByRole('button', { name: 'Quick tour' }).click();
  await expect(guide).toContainText('1 / 3');
});

test('window and equipment dialogs on the example room', async ({ page }) => {
  await page.locator('#advice [data-action=equipment]').click();
  await expect(title(page)).toHaveText('Equipment & placement');
  await modal(page).getByRole('button', { name: 'View floor plan' }).click();
  await expect(modal(page)).not.toHaveAttribute('open');
  await expect(page.locator('#drawing svg')).toBeVisible();
  await page.locator('[data-view=room]').click();
  const marker = page.locator('.twin-marker.shade');
  await expect(marker).toHaveCount(1);
  await marker.evaluate((b: HTMLElement) => b.click());
  await expect(title(page)).toHaveText('Window heat gain');
  await expect(modal(page)).toContainText('West · 5.5 m² of glass');
  await expect(modal(page)).toContainText('Exterior shading is active.');
  await modal(page).getByRole('button', { name: 'Remove shading' }).click();
  await expect(modal(page)).not.toHaveAttribute('open');
  await expect(page.locator('[data-upgrade=shade]')).not.toBeChecked();
  await expect(page.locator('#undo')).toBeVisible();
});

test('recommendations dialog applies a suggestion', async ({ page }) => {
  await page.locator('.rec-button[data-action=recommend]').click();
  await expect(title(page)).toHaveText('Your cooling plan');
  const before = await page.locator('#figures').textContent();
  await modal(page).locator('[data-suggestion]').first().click();
  await expect(title(page)).toHaveText('Your cooling plan');
  await expect(page.locator('#figures')).not.toHaveText(before!);
  await expect(page.locator('#undo')).toBeVisible();
});

test('share, location and install dialogs open from the header', async ({ page }) => {
  await page.locator('.utilities [data-action=share]').click();
  await expect(title(page)).toHaveText('Share a room');
  await page.keyboard.press('Escape');
  await page.locator('.utilities [data-action=location]').click();
  await expect(title(page)).toHaveText('Location & rates');
  await expect(page.locator('#site-map')).toBeVisible();
  await modal(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(modal(page)).not.toHaveAttribute('open');
  await page.locator('.credits [data-action=install]').click();
  await expect(title(page)).toHaveText('Install Riwaq');
});

test('scan source picker and phone code dialogs', async ({ page }) => {
  await page.locator('.room-actions [data-action=scan]').first().click();
  await expect(title(page)).toHaveText('Scan your space');
  await expect(page.locator('#media')).toHaveCount(1);
  await modal(page).getByRole('button', { name: 'Enter details manually' }).click();
  await expect(title(page)).toHaveText('Add a room');
  await page.keyboard.press('Escape');
  await page.locator('[data-action=phoneqr]').click();
  await expect(title(page)).toHaveText('Record on your phone');
  await expect(modal(page).locator('.phone-link svg').first()).toBeVisible();
});

test('rooms page whole-home plan and design lab dialogs', async ({ page }) => {
  await page.locator('nav a[href$="rooms"]').click();
  await expect(page.locator('#figures .stat')).toHaveCount(4);
  await page.locator('[data-action=homePlan]').click();
  await expect(title(page)).toHaveText('Whole-home cooling plan');
  await page.locator('#accept-home').click();
  await expect(modal(page)).not.toHaveAttribute('open');
  await expect(page.locator('#undo')).toBeVisible();
  await page.locator('nav a[href$="design"]').click();
  await expect(page.locator('#figures .stat')).toHaveCount(4);
  const before = await page.locator('#figures').textContent();
  await page.locator('[data-period=day]').click();
  await expect(page.locator('#figures')).not.toHaveText(before!);
  await page.locator('.lab-heading [data-lab=save]').click();
  await expect(title(page)).toHaveText('Save design');
  await modal(page).getByRole('button', { name: 'Save design' }).click();
  await expect(page.locator('#saved')).toContainText('Option 1');
  await page.locator('.lab-heading [data-action=location]').click();
  await expect(title(page)).toHaveText('Choose a building site');
});

test('Arabic translation applies to studio content and dialogs', async ({ page }) => {
  await page.locator('[data-action=language]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('#impact h2')).toContainText('الأثر المتوقع');
  await expect(page.locator('.chart h2')).toHaveText('استهلاك الكهرباء بالساعة');
  await page.locator('[data-period=day]').click();
  await expect(page.locator('[data-period=day]')).toHaveText('يومي');
  await expect(page.locator('#equiv')).toContainText('شجرة');
  await page.locator('[data-action=edit]').first().click();
  await expect(title(page)).toHaveText('تعديل الغرفة');
  await page.keyboard.press('Escape');
  await page.locator('[data-action=language]').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('#impact h2')).toContainText('Estimated impact');
});

test('mobile impact bar scrolls to the impact panel', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const bar = page.locator('#mobile-impact');
  await expect(bar).toContainText('kWh');
  await expect(bar).toContainText('Yearly');
  await bar.locator('[data-action=impact]').click();
  await expect(page.locator('#impact')).toBeInViewport();
});

test('a scanned room can be checked and refined in 3D', async ({ page }) => {
  await page.locator('.room-actions [data-action=scan]').first().click();
  await page.locator('#media').setInputFiles('public/assets/living.png');
  await expect(title(page)).toHaveText('Review your scan', { timeout: 45000 });
  await expect(modal(page).locator('fieldset.review-block')).toHaveCount(1);
  await expect(modal(page).locator('[name="0-width"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Create cooling plan' }).click();
  await expect(modal(page)).not.toHaveAttribute('open');
  await expect(page.locator('.eyebrow').first()).toHaveText('Your room scan · clears on reload');
  await expect(page.locator('.room-actions [data-action=edit]')).toHaveText('Check estimates');
  await page.locator('[data-action=refine]').click();
  await expect(title(page)).toHaveText('Refine your 3D room');
  const rows = modal(page).locator('fieldset.object-row');
  const count = await rows.count();
  await page.locator('#object-add').click();
  await expect(rows).toHaveCount(count + 1);
  await rows.last().locator('[data-remove-object]').click();
  await expect(rows).toHaveCount(count);
  await page.locator('#object-add').click();
  await modal(page).getByRole('button', { name: 'Save layout' }).click();
  await expect(modal(page)).not.toHaveAttribute('open');
  await expect(page.locator('#toast')).toHaveText('Room layout updated.');
  await page.locator('[data-action=refine]').click();
  await expect(rows).toHaveCount(count + 1);
});
