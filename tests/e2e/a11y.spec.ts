import { expect, test } from '@playwright/test';

// US-010 AC4 in a real browser: Esc closes a Sheet, the 2 px accent focus ring on every
// interactive element, role="group" + aria-pressed, and reduced motion.
test.skip(({ isMobile }) => isMobile, 'keyboard focus checks run on desktop');

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ colorScheme: 'light' });
});

test('every interactive element shows a 2 px accent focus ring', async ({ page }) => {
  await page.goto('/__gallery');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Components');
  const accent = await page.evaluate(() => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--accent)';
    document.body.append(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  });

  const seen = new Set<string>();
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const ring = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const s = getComputedStyle(el);
      return {
        what: `${el.tagName.toLowerCase()} ${el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30) ?? ''}`,
        width: s.outlineWidth,
        style: s.outlineStyle,
        color: s.outlineColor,
      };
    });
    if (!ring) continue;
    seen.add(ring.what);
    expect(ring, ring.what).toMatchObject({ width: '2px', style: 'solid', color: accent });
  }
  // Covers nav links, buttons, inputs, selects and segmented buttons.
  expect(seen.size).toBeGreaterThan(15);
});

test('segmented controls are groups of aria-pressed buttons', async ({ page }) => {
  await page.goto('/__gallery');
  const group = page.getByRole('group', { name: 'Need or Want' });
  await expect(group.getByRole('button')).toHaveCount(3);
  await group.getByRole('button', { name: 'Want' }).click();
  await expect(group.getByRole('button', { name: 'Want' })).toHaveAttribute('aria-pressed', 'true');
  await expect(group.getByRole('button', { name: 'Default' })).toHaveAttribute(
    'aria-pressed',
    'false',
  );
});

test('Esc closes the sheet and focus returns to the opener', async ({ page }) => {
  await page.goto('/__gallery');
  const opener = page.getByRole('button', { name: 'Open sheet' });
  await opener.click();
  const sheet = page.getByRole('dialog', { name: 'Add expense' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole('textbox', { name: 'Amount' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(opener).toBeFocused();
});

test('the sheet slides in normally, but not with reduced motion', async ({ page }) => {
  await page.goto('/__gallery?open=sheet');
  const animation = () =>
    page.getByTestId('sheet').evaluate((el) => getComputedStyle(el).animationName);
  expect(await animation()).toBe('sheet-up');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/__gallery?open=sheet');
  expect(await animation()).toBe('none');
});

test('the syncing spinner stops with reduced motion', async ({ page }) => {
  await page.goto('/');
  const spin = () =>
    page.evaluate(() => {
      const el = document.createElement('span');
      el.className = 'spin';
      document.body.append(el);
      const name = getComputedStyle(el).animationName;
      el.remove();
      return name;
    });
  expect(await spin()).toBe('spin');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await spin()).toBe('none');
});
