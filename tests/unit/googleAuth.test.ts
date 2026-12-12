import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExpenseDB } from '../../src/db/schema';
import {
  ACCOUNT_SETTING_KEY,
  DRIVE_ABOUT_URL,
  DRIVE_FILE_SCOPE,
  GIS_SCRIPT_URL,
  GoogleAuthError,
  SESSION_STORAGE_KEY,
  createGoogleAuth,
  loadGoogleIdentity,
  resetGoogleIdentityLoader,
  type GoogleOAuth2,
} from '../../src/sync/googleAuth';
import { freshDbName, openDb } from './dbHelpers';
import { aboutResponse, fakeGis, memorySession, type FakeOutcome } from './fakeGis';

const CLIENT_ID = '1234-abc.apps.googleusercontent.com';
const NOW = Date.parse('2027-01-05T10:00:00Z');

describe('createGoogleAuth', () => {
  let db: ExpenseDB;
  beforeEach(() => {
    db = openDb(freshDbName());
  });
  afterEach(async () => {
    await db.delete();
  });

  function setup(
    outcome?: FakeOutcome,
    overrides: Partial<Parameters<typeof createGoogleAuth>[0]> = {},
  ) {
    const gis = fakeGis(outcome);
    const fetchFn = aboutResponse();
    const session = memorySession();
    const auth = createGoogleAuth({
      db,
      clientId: CLIENT_ID,
      loadGis: async () => gis.oauth2,
      fetchFn,
      session,
      now: () => NOW,
      isOnline: () => true,
      ...overrides,
    });
    return { auth, gis, fetchFn, session };
  }

  // AC1: "Connect Google Drive" opens Google sign-in.
  it('opens Google sign-in with this app’s client ID (AC1)', async () => {
    const { auth, gis } = setup();
    await auth.connect();
    expect(gis.oauth2.initTokenClient).toHaveBeenCalledTimes(1);
    expect(gis.configs[0]!.client_id).toBe(CLIENT_ID);
    expect(gis.prompts).toEqual(['']);
  });

  // AC3: the OAuth scope requested is drive.file and nothing else.
  it('requests only the drive.file scope (AC3)', async () => {
    const { auth, gis } = setup();
    await auth.connect();
    expect(gis.configs[0]!.scope).toBe('https://www.googleapis.com/auth/drive.file');
    expect(gis.configs[0]!.scope).toBe(DRIVE_FILE_SCOPE);
  });

  // AC2: when sign-in succeeds, the app knows the connected account's email.
  it('reads the account email from Drive and saves it (AC2)', async () => {
    const { auth, fetchFn, session } = setup();
    const result = await auth.connect();

    expect(fetchFn).toHaveBeenCalledWith(DRIVE_ABOUT_URL, {
      headers: { Authorization: 'Bearer token-123' },
    });
    expect(result.account).toEqual({
      email: 'owner@example.com',
      displayName: 'Owner',
      connectedAt: '2027-01-05T10:00:00.000Z',
    });
    expect((await db.settings.get(ACCOUNT_SETTING_KEY))?.value).toEqual(result.account);
    expect(JSON.parse(session.data.get(SESSION_STORAGE_KEY)!)).toMatchObject({
      accessToken: 'token-123',
      expiresAt: NOW + 3599 * 1000,
    });
  });

  it('never stores the access token in IndexedDB', async () => {
    const { auth } = setup();
    await auth.connect();
    const everything = JSON.stringify(await db.settings.toArray());
    expect(everything).not.toContain('token-123');
  });

  it.each<[string, FakeOutcome, string]>([
    ['the user closes the popup', { kind: 'error-callback', type: 'popup_closed' }, 'cancelled'],
    [
      'the popup is blocked',
      { kind: 'error-callback', type: 'popup_failed_to_open' },
      'popup-blocked',
    ],
    ['the user refuses access', { kind: 'token-error', error: 'access_denied' }, 'denied'],
    ['Google returns another error', { kind: 'token-error', error: 'server_error' }, 'failed'],
    [
      'drive.file is unticked on the consent screen',
      { kind: 'grant', scope: 'openid' },
      'scope-not-granted',
    ],
  ])('fails cleanly when %s', async (_label, outcome, code) => {
    const { auth } = setup(outcome);
    await expect(auth.connect()).rejects.toMatchObject({ name: 'GoogleAuthError', code });
    expect(await db.settings.get(ACCOUNT_SETTING_KEY)).toBeUndefined();
  });

  it('reports a failed account lookup', async () => {
    for (const fetchFn of [
      vi.fn(async () => new Response('nope', { status: 401 })),
      vi.fn(async () => new Response(JSON.stringify({ user: {} }))),
      vi.fn(async () => {
        throw new TypeError('network');
      }),
    ]) {
      const { auth } = setup(undefined, { fetchFn });
      await expect(auth.connect()).rejects.toMatchObject({ code: 'account-lookup-failed' });
    }
  });

  it('explains when this build has no client ID', async () => {
    const { auth, gis } = setup(undefined, { clientId: undefined });
    expect(auth.isConfigured).toBe(false);
    await expect(auth.connect()).rejects.toMatchObject({ code: 'not-configured' });
    expect(gis.oauth2.initTokenClient).not.toHaveBeenCalled();
  });

  it('explains when the device is offline', async () => {
    const { auth } = setup(undefined, { isOnline: () => false });
    await expect(auth.connect()).rejects.toMatchObject({ code: 'offline' });
  });

  it('restores the session from sessionStorage and drops it when it expires', async () => {
    let now = NOW;
    const first = setup(undefined, { now: () => now });
    await first.auth.connect();
    const second = createGoogleAuth({
      db,
      clientId: CLIENT_ID,
      session: first.session,
      now: () => now,
    });
    expect(second.getSession()?.account.email).toBe('owner@example.com');

    now = NOW + 3599 * 1000 - 30_000; // inside the 1-minute safety margin
    expect(second.getSession()).toBeNull();
    expect(first.session.data.has(SESSION_STORAGE_KEY)).toBe(false);
  });

  it('ignores a corrupt saved session', () => {
    const session = memorySession();
    session.setItem(SESSION_STORAGE_KEY, '{broken');
    expect(createGoogleAuth({ db, clientId: CLIENT_ID, session }).getSession()).toBeNull();
  });

  it('disconnect forgets the account and revokes the token', async () => {
    const { auth, gis, session } = setup();
    await auth.connect();
    await auth.disconnect();
    expect(gis.oauth2.revoke).toHaveBeenCalledWith('token-123', expect.any(Function));
    expect(await db.settings.get(ACCOUNT_SETTING_KEY)).toBeUndefined();
    expect(session.data.has(SESSION_STORAGE_KEY)).toBe(false);
    expect(auth.getSession()).toBeNull();
  });

  it('disconnect still works offline or when Google is unreachable', async () => {
    const { auth } = setup();
    await auth.connect();
    const failing = createGoogleAuth({
      db,
      clientId: CLIENT_ID,
      session: memorySession(),
      loadGis: async () => {
        throw new GoogleAuthError('script-failed', 'x');
      },
    });
    await expect(failing.disconnect()).resolves.toBeUndefined();
    await expect(auth.disconnect()).resolves.toBeUndefined();
    expect(await db.settings.get(ACCOUNT_SETTING_KEY)).toBeUndefined();
  });
});

describe('loadGoogleIdentity', () => {
  afterEach(() => {
    resetGoogleIdentityLoader();
    delete window.google;
    document.head.querySelectorAll('script').forEach((s) => s.remove());
  });

  it('injects the Google Identity Services script once and resolves when it loads', async () => {
    const first = loadGoogleIdentity(document);
    const second = loadGoogleIdentity(document);
    const scripts = document.head.querySelectorAll(`script[src="${GIS_SCRIPT_URL}"]`);
    expect(scripts).toHaveLength(1);

    const oauth2 = {} as GoogleOAuth2;
    window.google = { accounts: { oauth2 } };
    scripts[0]!.dispatchEvent(new Event('load'));
    await expect(first).resolves.toBe(oauth2);
    expect(second).toBe(first);
  });

  it('resolves at once when the script is already loaded', async () => {
    const oauth2 = {} as GoogleOAuth2;
    window.google = { accounts: { oauth2 } };
    await expect(loadGoogleIdentity(document)).resolves.toBe(oauth2);
    expect(document.head.querySelector('script')).toBeNull();
  });

  it('rejects, and allows a retry, when the script fails to load', async () => {
    const attempt = loadGoogleIdentity(document);
    document.head.querySelector('script')!.dispatchEvent(new Event('error'));
    await expect(attempt).rejects.toMatchObject({ code: 'script-failed' });
    expect(document.head.querySelector('script')).toBeNull();
    loadGoogleIdentity(document).catch(() => {});
    expect(document.head.querySelectorAll('script')).toHaveLength(1);
  });

  it('rejects when the script loads without the oauth2 API, or times out', async () => {
    const loaded = loadGoogleIdentity(document);
    document.head.querySelector('script')!.dispatchEvent(new Event('load'));
    await expect(loaded).rejects.toMatchObject({ code: 'script-failed' });

    vi.useFakeTimers();
    try {
      const slow = loadGoogleIdentity(document, 1000);
      vi.advanceTimersByTime(1000);
      await expect(slow).rejects.toMatchObject({ code: 'script-failed' });
    } finally {
      vi.useRealTimers();
    }
  });
});
