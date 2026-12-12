import type { BrowserContext, Page } from '@playwright/test';

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const E2E_ACCESS_TOKEN = 'e2e-token';

/**
 * Stands in for https://accounts.google.com/gsi/client. Like the real token client, it opens a
 * popup on accounts.google.com with the client ID and scope, then reports the outcome.
 */
export const FAKE_GIS = `
window.google = Object.assign(window.google || {}, { accounts: { oauth2: {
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
} } });`;

/**
 * Stands in for https://apis.google.com/js/api.js and the Picker module. The picker "opens"
 * when the app shows it; the test then picks a folder with `pickFolder` or cancels.
 */
export const FAKE_PICKER = `
window.gapi = { load(name, options) {
  if (name !== 'picker') return options.onerror && options.onerror();
  function DocsView(viewId) { this.viewId = viewId; this.options = {}; }
  ['setSelectFolderEnabled', 'setIncludeFolders', 'setMimeTypes', 'setOwnedByMe'].forEach((m) => {
    DocsView.prototype[m] = function (v) { this.options[m] = v; return this; };
  });
  function PickerBuilder() { this.config = { views: [] }; }
  PickerBuilder.prototype.addView = function (v) { this.config.views.push(v.options); return this; };
  ['setOAuthToken', 'setAppId', 'setDeveloperKey', 'setTitle'].forEach((m) => {
    PickerBuilder.prototype[m] = function (v) { this.config[m] = v; return this; };
  });
  PickerBuilder.prototype.setCallback = function (cb) { this.callback = cb; return this; };
  PickerBuilder.prototype.build = function () {
    const builder = this;
    return { setVisible() {
      window.__pickerConfig = builder.config;
      window.__pickFolder = (id) => builder.callback(id
        ? { action: 'picked', docs: [{ id, mimeType: 'application/vnd.google-apps.folder' }] }
        : { action: 'cancel' });
    } };
  };
  window.google = Object.assign(window.google || {}, { picker: {
    PickerBuilder, DocsView,
    ViewId: { FOLDERS: 'folders' },
    Action: { PICKED: 'picked', CANCEL: 'cancel' },
  } });
  options.callback();
} };`;

export async function stubGoogle(context: BrowserContext) {
  await context.route('https://apis.google.com/js/api.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: FAKE_PICKER }),
  );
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

export async function openSignIn(page: Page) {
  const popupPromise = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Connect Google Drive' }).click();
  return popupPromise;
}

/** Completes the stubbed Google sign-in started by `openSignIn`. */
export function finishSignIn(page: Page, outcome: 'ok' | 'cancel' = 'ok') {
  return page.evaluate(
    (o) => (window as unknown as { __finishGoogleSignIn(o: string): void }).__finishGoogleSignIn(o),
    outcome,
  );
}

/** Picks a folder (or cancels with null) in the stubbed Google Picker, once it is open. */
export async function pickFolder(page: Page, folderId: string | null) {
  await page.waitForFunction(() => '__pickFolder' in window);
  await page.evaluate(
    (id) => (window as unknown as { __pickFolder(id: string | null): void }).__pickFolder(id),
    folderId,
  );
}
