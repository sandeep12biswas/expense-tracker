import { expect, test } from '@playwright/test';

// US-002 AC2: the same static files work under GitHub Pages' project path.
const BASE = '/expense-tracker/';

test.describe('AC2: hosted under a GitHub Pages sub-path', () => {
  test('loads the app and every asset from the sub-path', async ({ page }) => {
    const failed: string[] = [];
    page.on('response', (r) => {
      if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`);
    });
    await page.goto(BASE);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard');
    // Client-side navigation stays under the sub-path (mobile: Settings is reached via Admin).
    await page.getByTestId('bottom-nav').getByRole('link', { name: 'Admin' }).click();
    await page.getByRole('main').getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL(`${BASE}settings`);
    await expect(page.getByTestId('device-id')).toHaveText(/^[0-9a-f]{8}$/);
    expect(failed).toEqual([]);
  });

  test('serves the manifest and icons relative to the sub-path', async ({ page, request }) => {
    await page.goto(BASE);
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBe(`${BASE}manifest.webmanifest`);
    const manifest = await (await request.get(href!)).json();
    expect(manifest.start_url).toBe('./');
    for (const icon of manifest.icons as { src: string }[]) {
      expect((await request.get(`${BASE}${icon.src}`)).ok(), icon.src).toBe(true);
    }
  });

  test('installs a service worker scoped to the sub-path and starts offline', async ({
    page,
    context,
  }) => {
    await page.goto(BASE);
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    expect(new URL(scope).pathname).toBe(BASE);

    await page.reload();
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state ?? null))
      .toBe('activated');

    await context.setOffline(true);
    await page.goto(`${BASE}transactions`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Transactions');
  });

  test('serves nothing outside the sub-path, like a project site', async ({ request }) => {
    expect((await request.get('/')).status()).toBe(404);
    expect((await request.get('/manifest.webmanifest')).status()).toBe(404);
  });
});
