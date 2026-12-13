import { expect, test } from '@playwright/test';

// Runs against a build made with BRAND=indigo (see playwright.config.ts, project "brand").
test.describe('US-007 AC2: a second brand is a rebuild, not an edit', () => {
  test('title, name, logo and theme colour come from the indigo brand', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle('Household Ledger');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Household Ledger');
    await expect(page.getByTestId('brand-name')).toHaveText('Ledger');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#4338ca');
  });

  test('the manifest and icons are the indigo brand’s', async ({ page, request }) => {
    await page.goto('/');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    const manifest = await (await request.get(new URL(href!, page.url()).toString())).json();
    expect(manifest).toMatchObject({
      name: 'Household Ledger',
      short_name: 'Ledger',
      theme_color: '#4338ca',
    });
    const svg = await (await request.get('/icon.svg')).text();
    expect(svg).toContain('aria-label="Household Ledger"');
  });

  test('the palette and fonts follow the brand', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    const tokens = await page.evaluate(() => {
      const s = getComputedStyle(document.documentElement);
      return {
        accent: s.getPropertyValue('--accent').trim(),
        font: getComputedStyle(document.body).fontFamily,
      };
    });
    expect(tokens.accent).toBe('#4338ca');
    expect(tokens.font).toContain('IBM Plex Sans');
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.fonts.check('16px "IBM Plex Sans"'))).toBe(true);
  });

  test('dark theme uses the brand’s dark palette', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    const accent = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
    );
    expect(accent).toBe('#a5b4fc');
  });
});
