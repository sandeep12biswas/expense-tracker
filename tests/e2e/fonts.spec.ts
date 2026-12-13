import { expect, test } from '@playwright/test';

test.describe('US-007: default brand and self-hosted fonts', () => {
  test('AC1: title, header and logo come from the brand config', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Family Expense Tracker');
    await expect(page.getByTestId('brand-name')).toHaveText('Family Expenses');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#0f766e');
  });

  test('AC4: no request goes to a font CDN', async ({ page }) => {
    const external: string[] = [];
    page.on('request', (r) => {
      if (!r.url().startsWith('http://localhost')) external.push(r.url());
    });
    await page.goto('/');
    await page.evaluate(() => document.fonts.ready);
    expect(external.filter((u) => /font/i.test(u))).toEqual([]);
  });

  test('AC4: after one load, fonts and logo still render offline', async ({ context, page }) => {
    await page.goto('/');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await page.reload();
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller?.state ?? null))
      .toBe('activated');

    await context.setOffline(true);
    await page.reload();
    await page.evaluate(() => document.fonts.ready);
    const result = await page.evaluate(async () => {
      // Force both families to load (the display face is only used by headings).
      await Promise.all([
        document.fonts.load('600 16px Inter'),
        document.fonts.load('600 24px "Space Grotesk"'),
      ]);
      const logo = document.querySelector<HTMLImageElement>('[data-testid="brand-logo"]');
      return {
        inter: document.fonts.check('600 16px Inter'),
        grotesk: document.fonts.check('600 24px "Space Grotesk"'),
        loaded: [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family),
        logo: (logo?.complete ?? false) && (logo?.naturalWidth ?? 0) > 0,
      };
    });
    expect(result.loaded).toEqual(expect.arrayContaining(['Inter', 'Space Grotesk']));
    expect(result.inter).toBe(true);
    expect(result.grotesk).toBe(true);
    expect(result.logo).toBe(true);
  });
});
