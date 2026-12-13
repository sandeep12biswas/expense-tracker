import { expect, test, type Locator, type Page } from '@playwright/test';

// US-009: the responsive shell at each breakpoint (04-ui-design §3). Runs in desktop Chrome
// with an explicit viewport, so the widths are exact.
test.skip(({ isMobile }) => isMobile, 'viewport sizes are set per test');

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  if (!b) throw new Error('not visible');
  return b;
}

async function open(page: Page, width: number, path = '/') {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(path);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test.describe('AC1: mobile (< 768 px)', () => {
  test('header, 4-item bottom nav and FAB above the nav', async ({ page }) => {
    await open(page, 360);
    await expect(page.getByTestId('app-header')).toBeVisible();
    await expect(page.getByTestId('sync-badge')).toBeVisible();
    await expect(page.getByTestId('sidebar')).toBeHidden();

    const nav = page.getByTestId('bottom-nav');
    await expect(nav).toBeVisible();
    await expect(nav.getByRole('link')).toHaveText([
      'Dashboard',
      'Transactions',
      'Import',
      'Admin',
    ]);
    const navBox = await box(nav);
    expect(navBox.y + navBox.height).toBeCloseTo(800, 0);
    expect(navBox.height).toBe(72);

    const fab = await box(page.getByTestId('fab'));
    expect(fab.width).toBe(56);
    expect(fab.x + fab.width).toBeCloseTo(360 - 20, 0);
    expect(fab.y + fab.height).toBeLessThan(navBox.y); // above the nav
  });

  test('767 px is still mobile', async ({ page }) => {
    await open(page, 767);
    await expect(page.getByTestId('bottom-nav')).toBeVisible();
    await expect(page.getByTestId('sidebar')).toBeHidden();
  });
});

test.describe('AC2: tablet (768–1023 px)', () => {
  for (const width of [768, 1023]) {
    test(`${width} px: 72 px icon-only sidebar with tooltips, no FAB`, async ({ page }) => {
      await open(page, width);
      const sidebar = page.getByTestId('sidebar');
      expect((await box(sidebar)).width).toBe(72);
      await expect(page.getByTestId('fab')).toBeHidden();
      await expect(page.getByTestId('bottom-nav')).toBeHidden();
      await expect(page.getByTestId('brand-name')).toBeHidden();
      // Icons only: items fit inside the 12 px side padding and 1 px border (no label room).
      expect(
        (await box(sidebar.getByRole('link', { name: 'Transactions' }))).width,
      ).toBeLessThanOrEqual(48);

      const link = sidebar.getByRole('link', { name: 'Transactions' });
      const tip = link.getByRole('tooltip');
      await expect(tip).toBeHidden();
      await link.hover();
      await expect(tip).toBeVisible();
      await expect(tip).toHaveText('Transactions');
    });
  }
});

test.describe('AC3: desktop (≥ 1024 px)', () => {
  test('240 px sidebar with brand, labels, Add button and sync card; content ≤ 1200 px', async ({
    page,
  }) => {
    await open(page, 1600);
    const sidebar = page.getByTestId('sidebar');
    expect((await box(sidebar)).width).toBe(240);
    await expect(page.getByTestId('brand-name')).toHaveText('Family Expenses');
    await expect(page.getByTestId('brand-logo')).toBeVisible();
    for (const label of ['Dashboard', 'Transactions', 'Import', 'Admin', 'Settings']) {
      await expect(sidebar.getByRole('link', { name: label })).toContainText(label);
    }
    await expect(sidebar.getByRole('button', { name: 'Add transaction' })).toContainText(
      'Add transaction',
    );
    await expect(page.getByTestId('sync-card')).toContainText('Not syncing');
    // Tooltips exist for the icon-only width but never show with labels visible.
    const tips = sidebar.locator('[role="tooltip"]');
    await expect(tips).toHaveCount(6);
    await sidebar.getByRole('link', { name: 'Transactions' }).hover();
    for (const tip of await tips.all()) await expect(tip).toBeHidden();

    const content = await box(page.getByTestId('content'));
    expect(content.width).toBe(1200);
    const padding = await page
      .getByTestId('content')
      .evaluate((el) => getComputedStyle(el).paddingLeft);
    expect(padding).toBe('32px');
    await expect(page.getByTestId('fab')).toBeHidden();
  });

  test('1024 px already shows the full sidebar', async ({ page }) => {
    await open(page, 1024);
    expect((await box(page.getByTestId('sidebar'))).width).toBe(240);
  });
});

test.describe('AC4: touch targets, current page, N shortcut', () => {
  test('nav targets are at least 44 px on mobile and desktop', async ({ page }) => {
    await open(page, 360);
    for (const link of await page.getByTestId('bottom-nav').getByRole('link').all()) {
      const b = await box(link);
      expect(b.height).toBeGreaterThanOrEqual(44);
      expect(b.width).toBeGreaterThanOrEqual(44);
    }
    expect((await box(page.getByTestId('fab'))).height).toBeGreaterThanOrEqual(44);
    expect((await box(page.getByTestId('sync-badge'))).height).toBeGreaterThanOrEqual(36);

    await open(page, 1280);
    const sidebar = page.getByTestId('sidebar');
    for (const target of [
      ...(await sidebar.getByRole('link').all()),
      sidebar.getByRole('button', { name: 'Add transaction' }),
    ]) {
      expect((await box(target)).height).toBeGreaterThanOrEqual(44);
    }
  });

  test('the active item has aria-current="page" and follows navigation', async ({ page }) => {
    await open(page, 1280);
    const sidebar = page.getByTestId('sidebar');
    await expect(sidebar.getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await sidebar.getByRole('link', { name: 'Import' }).click();
    await expect(page).toHaveURL(/\/import$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Import');
    await expect(sidebar.getByRole('link', { name: 'Import' })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(sidebar.locator('[aria-current="page"]')).toHaveCount(1);

    await open(page, 360, '/transactions');
    await expect(
      page.getByTestId('bottom-nav').getByRole('link', { name: 'Transactions' }),
    ).toHaveAttribute('aria-current', 'page');
  });

  test('N opens Add transaction on desktop, but not while typing in a field', async ({ page }) => {
    await open(page, 1280, '/settings');
    await page.keyboard.press('n');
    const dialog = page.getByRole('dialog', { name: 'Add transaction' });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Settings has no text field until sign-in, so add one the way a form would.
    await page.getByRole('main').evaluate((main) => {
      const input = document.createElement('input');
      input.setAttribute('aria-label', 'Note');
      main.append(input);
    });
    const field = page.getByRole('textbox', { name: 'Note' });
    await field.focus();
    await page.keyboard.press('n');
    await expect(dialog).toBeHidden();
    await expect(field).toHaveValue('n');
  });

  test('the FAB opens Add transaction on mobile', async ({ page }) => {
    await open(page, 360);
    await page.getByTestId('fab').click();
    await expect(page.getByRole('dialog', { name: 'Add transaction' })).toBeVisible();
  });
});
