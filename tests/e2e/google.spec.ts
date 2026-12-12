import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { E2E_GOOGLE_CLIENT_ID } from '../../playwright.config';

const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

/**
 * Stands in for https://accounts.google.com/gsi/client. Like the real token client, it opens a
 * popup on accounts.google.com with the client ID and scope, then reports the outcome.
 */
const FAKE_GIS = `
window.google = { accounts: { oauth2: {
  initTokenClient(config) {
    return { requestAccessToken(options) {
      const url = 'https://accounts.google.com/o/oauth2/v2/auth?response_type=token'
        + '&client_id=' + encodeURIComponent(config.client_id)
        + '&scope=' + encodeURIComponent(config.scope)
        + '&prompt=' + encodeURIComponent((options && options.prompt) || '');
      const popup = window.open(url, 'g_auth', 'width=480,height=640');
      window.__finishGoogleSignIn = (outcome) => {
        if (popup) popup.close();
        if (outcome === 'cancel') config.error_callback({ type: 'popup_closed' });
        else config.callback({ access_token: 'e2e-token', expires_in: 3599, scope: config.scope, token_type: 'Bearer' });
      };
    } };
  },
  hasGrantedAllScopes(response, ...scopes) { return scopes.every((s) => response.scope.split(' ').includes(s)); },
  revoke(token, done) { window.__revoked = token; if (done) done(); },
} } };`;

async function stubGoogle(context: BrowserContext) {
  await context.route('https://accounts.google.com/gsi/client', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_GIS }),
  );
  await context.route('https://accounts.google.com/o/oauth2/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Sign in – Google Accounts</title>' }),
  );
  await context.route('https://www.googleapis.com/drive/v3/about**', (route) =>
    route.request().headers().authorization === 'Bearer e2e-token'
      ? route.fulfill({
          json: { user: { emailAddress: 'owner@example.com', displayName: 'Owner' } },
        })
      : route.fulfill({ status: 401, json: {} }),
  );
}

async function openSignIn(page: Page) {
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Connect Google Drive' }).click();
  return popupPromise;
}

test.describe('US-101: connect Google account', () => {
  test.beforeEach(async ({ context }) => {
    await stubGoogle(context);
  });

  test('AC1 + AC3: "Connect Google Drive" opens Google sign-in asking only for drive.file', async ({
    page,
  }) => {
    await page.goto('/');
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
    await page.goto('/');
    await openSignIn(page);
    await page.evaluate(() =>
      (window as unknown as { __finishGoogleSignIn(o: string): void }).__finishGoogleSignIn('ok'),
    );

    await expect(page.getByTestId('google-account')).toHaveText('Connected as owner@example.com');
    await page.reload();
    await expect(page.getByTestId('google-account')).toHaveText('Connected as owner@example.com');
  });

  test('a cancelled sign-in explains itself and can be retried', async ({ page }) => {
    await page.goto('/');
    await openSignIn(page);
    await page.evaluate(() =>
      (window as unknown as { __finishGoogleSignIn(o: string): void }).__finishGoogleSignIn(
        'cancel',
      ),
    );

    await expect(page.getByRole('alert')).toHaveText('Sign-in was cancelled.');
    await expect(page.getByRole('button', { name: 'Connect Google Drive' })).toBeEnabled();
  });

  test('disconnect revokes the token and forgets the account', async ({ page }) => {
    await page.goto('/');
    await openSignIn(page);
    await page.evaluate(() =>
      (window as unknown as { __finishGoogleSignIn(o: string): void }).__finishGoogleSignIn('ok'),
    );
    await page.getByRole('button', { name: 'Disconnect' }).click();

    await expect(page.getByRole('button', { name: 'Connect Google Drive' })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { __revoked?: string }).__revoked)).toBe(
      'e2e-token',
    );
  });
});
