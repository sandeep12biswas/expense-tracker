import { chromium, expect, test, type Page } from '@playwright/test';

/** Load the app, wait for the service worker, and reload so it controls the page. */
async function loadUntilControlledByServiceWorker(page: Page) {
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect
    .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state ?? null))
    .toBe('activated');
}

test.describe('AC1 / AC3: installable', () => {
  test('links a valid web app manifest', async ({ page, request }) => {
    await page.goto('/');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();

    const response = await request.get(new URL(href!, page.url()).toString());
    expect(response.ok()).toBe(true);
    const manifest = await response.json();
    expect(manifest).toMatchObject({
      name: 'Family Expense Tracker',
      short_name: 'Family Expenses',
      display: 'standalone',
      start_url: './',
      scope: './',
    });
    for (const icon of manifest.icons as { src: string }[]) {
      const iconResponse = await request.get(new URL(icon.src, response.url()).toString());
      expect(iconResponse.ok(), icon.src).toBe(true);
      expect(iconResponse.headers()['content-type']).toContain('image/png');
    }
  });

  test('has the iOS home-screen tags', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
      'href',
      /apple-touch-icon-180x180\.png$/,
    );
    await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute(
      'content',
      'yes',
    );
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0f766e');
  });

  test('Chrome reports no installability errors', async ({ browserName, baseURL }, testInfo) => {
    test.skip(browserName !== 'chromium', 'CDP is Chromium-only');
    // Default Playwright contexts are incognito, where Chrome never offers to install apps,
    // so this check uses a real (persistent) profile.
    const context = await chromium.launchPersistentContext(testInfo.outputPath('profile'), {
      channel: 'chrome',
      baseURL,
    });
    try {
      const page = context.pages()[0] ?? (await context.newPage());
      await loadUntilControlledByServiceWorker(page);
      const cdp = await context.newCDPSession(page);
      const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
      expect(installabilityErrors).toEqual([]);
    } finally {
      await context.close();
    }
  });
});

test.describe('AC2: starts offline after the first load', () => {
  test('reloads with no network and shows the app', async ({ page, context }) => {
    await loadUntilControlledByServiceWorker(page);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard');

    // The network status lives on Settings since the app shell (US-009).
    await page.goto('/settings');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
    await expect(page.getByTestId('network-status')).toHaveText('Offline – everything still works');
  });

  test('opens an in-app deep link offline from the cached shell', async ({ page, context }) => {
    await loadUntilControlledByServiceWorker(page);

    await context.setOffline(true);
    await page.goto('/transactions?month=2027-01');

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Transactions');
  });

  test('a fresh visit without a network fails, proving the cache is what serves the app', async ({
    page,
    context,
  }) => {
    await context.setOffline(true);
    await expect(page.goto('/')).rejects.toThrow();
  });
});
