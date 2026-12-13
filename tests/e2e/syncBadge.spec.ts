import { expect, test, type Page } from '@playwright/test';
import { FakeDrive } from '../support/fakeDrive';
import { stubDrive } from './driveStub';
import { E2E_ACCESS_TOKEN, finishSignIn, openSignIn, stubGoogle } from './googleStub';

const badge = (page: Page) => page.getByTestId('sync-badge');

test.describe('US-107: sync status indicator', () => {
  let drive: FakeDrive;

  test.beforeEach(async ({ context, page }) => {
    drive = new FakeDrive(E2E_ACCESS_TOKEN);
    await stubGoogle(context);
    await stubDrive(context, drive);
    await page.goto('/settings');
  });

  async function createHousehold(page: Page) {
    await openSignIn(page);
    await finishSignIn(page);
    await page.getByRole('button', { name: 'Create household' }).click();
    await expect(page.getByTestId('household-name')).toBeVisible();
  }

  test('AC1: the badge is in the header, visible at the top of the screen', async ({ page }) => {
    const header = page.getByRole('banner');
    await expect(header.getByTestId('sync-badge')).toBeVisible();
    await expect(badge(page)).toHaveText(/Not syncing/);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(badge(page)).toBeInViewport(); // the header stays on screen
  });

  test('AC2: Synced, Syncing and Offline in a real browser', async ({ context, page }) => {
    await createHousehold(page);
    await page.getByRole('button', { name: 'Sync now', exact: true }).click();
    await expect(badge(page)).toHaveText(/Synced/);

    // A slow Drive: the badge shows Syncing until it answers.
    let release: () => void = () => {};
    const slow = new Promise<void>((resolve) => (release = resolve));
    await context.route('https://www.googleapis.com/drive/v3/files?**', async (route) => {
      await slow;
      await route.fallback();
    });
    await page.getByRole('button', { name: 'Sync now', exact: true }).click();
    await expect(badge(page)).toHaveText(/Syncing/);
    release();
    await expect(badge(page)).toHaveText(/Synced/);

    await context.setOffline(true);
    await expect(badge(page)).toHaveText(/Offline/);
    await context.setOffline(false);
    await expect(badge(page)).toHaveText(/Synced/);
  });

  test('AC2 + AC3: Error explains itself and "Try again now" recovers', async ({ page }) => {
    await createHousehold(page);
    drive.failures.push({ match: /GET .*drive\/v3\/files/, status: 500, times: 2 });
    await page.getByRole('button', { name: 'Sync now', exact: true }).click();
    await expect(badge(page)).toHaveText(/Error/);

    await badge(page).click();
    const help = page.getByRole('dialog', { name: 'Sync help' });
    await expect(help).toContainText("Sync didn't work: Google Drive request failed (500).");
    await expect(help).toContainText('The app will try again by itself at');
    drive.failures = [];
    await help.getByRole('button', { name: 'Try again now' }).click();
    await expect(badge(page)).toHaveText(/Synced/);
  });

  test('AC2 + AC3: Sign-in needed in a new tab explains itself and signs in', async ({
    context,
    page,
  }) => {
    await createHousehold(page);
    // A new tab has no Google token (it lives in each tab's session storage).
    const tab = await context.newPage();
    await tab.goto('/settings');
    await expect(badge(tab)).toHaveText(/Sign-in needed/);

    await badge(tab).click();
    const help = tab.getByRole('dialog', { name: 'Sync help' });
    await expect(help).toContainText('Your Google sign-in has expired');
    const popup = tab.waitForEvent('popup');
    await help.getByRole('button', { name: 'Sign in to Google' }).click();
    await popup;
    await finishSignIn(tab);
    await expect(badge(tab)).toHaveText(/Synced/);
    await expect(help).toHaveCount(0);
  });
});
