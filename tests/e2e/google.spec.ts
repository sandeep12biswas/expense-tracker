import { expect, test } from '@playwright/test';
import { E2E_GOOGLE_CLIENT_ID } from '../../playwright.config';
import { DRIVE_FILE_SCOPE, finishSignIn, openSignIn, stubGoogle } from './googleStub';

test.describe('US-101: connect Google account', () => {
  test.beforeEach(async ({ context }) => {
    await stubGoogle(context);
  });

  test('AC1 + AC3: "Connect Google Drive" opens Google sign-in asking only for drive.file', async ({
    page,
  }) => {
    await page.goto('/settings');
    const popup = await openSignIn(page);

    const url = new URL(popup.url());
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('client_id')).toBe(E2E_GOOGLE_CLIENT_ID);
    expect(url.searchParams.get('scope')).toBe(DRIVE_FILE_SCOPE);
    await expect(popup).toHaveTitle(/Google Accounts/);
  });

  test('AC2: after sign-in the app shows the account email, also after a reload', async ({
    page,
  }) => {
    await page.goto('/settings');
    await openSignIn(page);
    await finishSignIn(page);

    await expect(page.getByTestId('google-account')).toHaveText('Connected as owner@example.com');
    await page.reload();
    await expect(page.getByTestId('google-account')).toHaveText('Connected as owner@example.com');
  });

  test('a cancelled sign-in explains itself and can be retried', async ({ page }) => {
    await page.goto('/settings');
    await openSignIn(page);
    await finishSignIn(page, 'cancel');

    await expect(page.getByRole('alert')).toHaveText('Sign-in was cancelled.');
    await expect(page.getByRole('button', { name: 'Connect Google Drive' })).toBeEnabled();
  });

  test('disconnect revokes the token and forgets the account', async ({ page }) => {
    await page.goto('/settings');
    await openSignIn(page);
    await finishSignIn(page);
    await page.getByRole('button', { name: 'Disconnect' }).click();

    await expect(page.getByRole('button', { name: 'Connect Google Drive' })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __revoked?: string }).__revoked)).toBe(
      'e2e-token',
    );
  });
});
