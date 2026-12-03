import { expect, test, type Page } from '@playwright/test';

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('Failed to fetch manifest')) {
      errors.push(message.text());
    }
  });
  return errors;
}

async function seedDemo(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('smartcommute:demo-mode', '1');
  });
  await page.goto('/');
  await expect(page.getByText('What time should I leave home?')).toBeVisible();
}

test.describe('SmartCommute AI mobile PWA', () => {
  test('dashboard loads and every main tab works without runtime errors', async ({ page }) => {
    const errors = watchErrors(page);
    await seedDemo(page);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: 'START JOURNEY' })).toBeVisible();
    await expect(page.getByText('Recommended route')).toBeVisible();
    await expect(page.getByText('Transportation breakdown')).toBeVisible();

    for (const tab of ['Schedule', 'Routes', 'History', 'Analytics', 'Home']) {
      await page.getByRole('button', { name: tab, exact: true }).click();
      await expect(page.getByRole('button', { name: tab, exact: true })).toHaveAttribute('aria-current', 'page');
    }
    await expect(page.getByText('What time should I leave home?')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Arabic switches the whole layout to RTL and remains free of horizontal overflow', async ({ page }) => {
    const errors = watchErrors(page);
    await seedDemo(page);
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: 'العربية' }).click();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await page.getByRole('button', { name: /رجوع|Back/ }).first().click();
    await expect(page.getByText('متى أترك المنزل؟')).toBeVisible();
    await expect(page.getByRole('button', { name: 'الرئيسية', exact: true })).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  });

  test('first-time onboarding creates a schedule, a route and a cold-start plan', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/');
    await expect(page.getByText('STEP 1 OF 9')).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Add a lecture' }).click();
    await page.locator('#lecture-subject').fill('Operating Systems');
    await page.locator('#lecture-location').fill('Engineering Hall 5');
    await page.locator('#lecture-start').fill('09:30');
    await page.locator('#lecture-end').fill('11:00');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Operating Systems')).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    for (let i = 0; i < 3; i += 1) await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: /Add stage|Add transportation stage/ }).first().click();
    await page.locator('#route-name').fill('My Walk Route');
    await page.getByRole('dialog').getByRole('button', { name: 'Add', exact: true }).click();
    await page.locator('#stage-label').fill('Walk to university');
    await page.locator('#stage-from').fill('Home');
    await page.locator('#stage-to').fill('University');
    await page.locator('#stage-ride').fill('15');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).last().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).last().click();
    await expect(page.getByText('My Walk Route')).toBeVisible();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await page.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByText('Your plan is ready')).toBeVisible();
    await page.getByRole('button', { name: 'Open my dashboard' }).click();
    await expect(page.getByText('What time should I leave home?')).toBeVisible();
    await expect(page.getByText('No data').first()).toBeVisible();
    await page.reload();
    await expect(page.getByText('What time should I leave home?')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('active journey timestamps survive an app restart and invalid times are rejected', async ({ page }) => {
    const errors = watchErrors(page);
    await seedDemo(page);
    await page.getByRole('button', { name: 'START JOURNEY' }).click();
    await expect(page.getByRole('heading', { name: 'Live journey' })).toBeVisible();
    await page.locator('button.bg-gradient-to-r').first().click();
    await page.waitForTimeout(300);
    await page.reload();
    await expect(page.getByText('Journey in progress')).toBeVisible();
    await page.getByRole('button', { name: /Journey in progress/ }).click();
    await expect(page.getByRole('heading', { name: 'Live journey' })).toBeVisible();
    await expect(page.locator('body')).toContainText('Current stage');

    await page.getByRole('button', { name: 'Edit timestamps', exact: true }).first().click();
    const firstTime = page.locator('input[type="time"]').first();
    await firstTime.fill('23:50');
    const secondTime = page.locator('input[type="time"]').nth(1);
    await secondTime.fill('00:10');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Check that durations and times are valid.')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    expect(errors).toEqual([]);
  });

  test('history editing and backup export work', async ({ page }) => {
    const errors = watchErrors(page);
    await seedDemo(page);
    await page.getByRole('button', { name: 'History', exact: true }).click();
    await page.locator('button.glass-card').first().click();
    await expect(page.getByRole('heading', { name: 'Journey details' })).toBeVisible();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.locator('#edit-notes').fill('Edited journey note');
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
    await expect(page.locator('body')).toContainText('Journey history');

    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await page.getByRole('button', { name: 'Settings' }).click();
    await page.getByRole('button', { name: /Backup & restore/ }).click();
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export everything (JSON)' }).click();
    const download = await downloadPromise;
    expect(await download.suggestedFilename()).toMatch(/smartcommute-backup-.*\.json/);
    expect(errors).toEqual([]);
  });

  test('mobile layouts at small phone widths have no page-level horizontal scroll', async ({ page }) => {
    await seedDemo(page);
    for (const viewport of [
      { width: 320, height: 568 },
      { width: 375, height: 667 },
      { width: 430, height: 932 },
    ]) {
      await page.setViewportSize(viewport);
      await page.reload();
      await expect(page.getByText('What time should I leave home?')).toBeVisible();
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
    }
  });

  test('manifest is installable and the cached app starts offline', async ({ page, context }) => {
    test.setTimeout(90_000);
    const errors = watchErrors(page);
    await seedDemo(page);
    const manifestResponse = await page.request.get('/manifest.webmanifest');
    expect(manifestResponse.ok()).toBeTruthy();
    const manifest = await manifestResponse.json();
    expect(manifest.name).toBe('SmartCommute AI');
    expect(manifest.display).toBe('standalone');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);
    expect(manifest.icons.some((icon: { purpose?: string }) => icon.purpose === 'maskable')).toBe(true);
    for (const icon of manifest.icons) {
      const response = await page.request.get(new URL(icon.src, page.url()).toString());
      expect(response.ok()).toBeTruthy();
    }

    const serviceWorker = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return null;
      const registration = await navigator.serviceWorker.ready;
      return { scope: registration.scope, active: registration.active?.state ?? null };
    });
    expect(serviceWorker?.active).toBe('activated');
    await page.reload({ waitUntil: 'networkidle' });
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('What time should I leave home?')).toBeVisible({ timeout: 15_000 });
    await context.setOffline(false);
    expect(errors.filter((message) => !message.includes('Failed to fetch'))).toEqual([]);
  });
});
