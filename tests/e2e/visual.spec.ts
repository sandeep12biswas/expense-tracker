import { expect, test, type Page } from '@playwright/test';

// US-010 AC3: screenshots of the shell (US-009) and every base component at 360 px and
// 1280 px, light and dark. The `visual` project uses the default brand, `visual-brand` the
// sample second brand (US-007). Any unexpected diff fails CI.
// Update baselines on purpose with: npx playwright test --project visual --project visual-brand --update-snapshots

// No service worker: its "Ready to work offline" toast appears at a random moment.
test.use({ serviceWorkers: 'block' });

const SPECIMENS = ['button', 'field', 'segmented', 'badges', 'banner', 'toast', 'empty-state'];

/** Loads every font face up front: native controls can paint before a weight they use loads. */
async function fontsLoaded(page: Page) {
  await page.evaluate(async () => {
    await Promise.all([...document.fonts].map((face) => face.load().catch(() => undefined)));
    await document.fonts.ready;
  });
}

async function openGallery(page: Page, width: number, scheme: 'light' | 'dark', query = '') {
  await page.setViewportSize({ width, height: 900 });
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.goto(`/__gallery${query}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Components');
  await fontsLoaded(page);
}

for (const width of [360, 1280]) {
  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`${width} px, ${scheme}`, () => {
      test('app shell', async ({ page }) => {
        await page.setViewportSize({ width, height: 760 });
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        await page.goto('/');
        await expect(page.getByRole('heading', { level: 1 })).toHaveText('Dashboard');
        await fontsLoaded(page);
        await expect(page).toHaveScreenshot(`shell-${width}-${scheme}.png`);
      });

      test('components', async ({ page }) => {
        await openGallery(page, width, scheme);
        for (const name of SPECIMENS) {
          await expect(page.locator(`[data-specimen="${name}"]`)).toHaveScreenshot(
            `${name}-${width}-${scheme}.png`,
          );
        }
      });

      test('sheet', async ({ page }) => {
        await openGallery(page, width, scheme, '?open=sheet');
        await expect(page.getByRole('dialog', { name: 'Add expense' })).toBeVisible();
        await expect(page).toHaveScreenshot(`sheet-${width}-${scheme}.png`);
      });
    });
  }
}
