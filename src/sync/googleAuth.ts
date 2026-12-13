/**
 * Google sign-in with Google Identity Services' token model (03-design §8): browser-only OAuth,
 * no client secret, no refresh token. Access tokens live in memory and sessionStorage only.
 */
import type { ExpenseDB } from '../db/schema';
import type { GooglePickerApi } from './googlePicker';

/** Least privilege (NFR-05): only files the app created or the user picked. */
export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
/** Drive's `about.get` gives the account email with the drive.file scope; no profile scope needed. */
export const DRIVE_ABOUT_URL =
  'https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)';
export const ACCOUNT_SETTING_KEY = 'google.account';
export const SESSION_STORAGE_KEY = 'expense-tracker.google.session';

// Minimal typings for the parts of Google Identity Services the app uses.
export interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
  error_description?: string;
}

export interface TokenClientConfig {
  client_id: string;
  scope: string;
  callback: (response: TokenResponse) => void;
  error_callback?: (error: { type: string; message?: string }) => void;
}

export interface TokenClient {
  requestAccessToken(options?: { prompt?: '' | 'none' | 'consent' | 'select_account' }): void;
}

export interface GoogleOAuth2 {
  initTokenClient(config: TokenClientConfig): TokenClient;
  hasGrantedAllScopes(response: TokenResponse, ...scopes: string[]): boolean;
  revoke(accessToken: string, done?: () => void): void;
}

declare global {
  interface Window {
    google?: { accounts?: { oauth2?: GoogleOAuth2 }; picker?: GooglePickerApi };
  }
}

export type GoogleAuthErrorCode =
  | 'not-configured'
  | 'offline'
  | 'script-failed'
  | 'cancelled'
  | 'popup-blocked'
  | 'denied'
  | 'scope-not-granted'
  | 'account-lookup-failed'
  | 'failed';

export class GoogleAuthError extends Error {
  override name = 'GoogleAuthError';
  constructor(
    readonly code: GoogleAuthErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface GoogleAccount {
  email: string;
  displayName: string;
  connectedAt: string;
}

export interface GoogleSession {
  accessToken: string;
  /** Epoch ms. */
  expiresAt: number;
  account: GoogleAccount;
}

let gisPromise: Promise<GoogleOAuth2> | null = null;

/** Loads the Google Identity Services script once, on demand. */
export function loadGoogleIdentity(
  doc: Document = document,
  timeoutMs = 20_000,
): Promise<GoogleOAuth2> {
  const ready = () => doc.defaultView?.google?.accounts?.oauth2;
  const existing = ready();
  if (existing) return Promise.resolve(existing);
  if (gisPromise) return gisPromise;

  gisPromise = new Promise<GoogleOAuth2>((resolve, reject) => {
    const script = doc.createElement('script');
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      gisPromise = null;
      reject(
        new GoogleAuthError(
          'script-failed',
          "Couldn't reach Google sign-in. Check your connection and try again.",
        ),
      );
    };
    const timer = setTimeout(fail, timeoutMs);
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      const oauth2 = ready();
      if (!oauth2) {
        fail();
        return;
      }
      clearTimeout(timer);
      resolve(oauth2);
    };
    doc.head.appendChild(script);
  });
  return gisPromise;
}

/** Test hook: forget a cached script load. */
export function resetGoogleIdentityLoader(): void {
  gisPromise = null;
}

function errorFor(type: string | undefined): GoogleAuthError {
  switch (type) {
    case 'popup_closed':
      return new GoogleAuthError('cancelled', 'Sign-in was cancelled.');
    case 'popup_failed_to_open':
      return new GoogleAuthError(
        'popup-blocked',
        'The Google sign-in window was blocked. Allow pop-ups for this site and try again.',
      );
    case 'access_denied':
      return new GoogleAuthError('denied', 'Google Drive access was not allowed.');
    default:
      return new GoogleAuthError('failed', `Google sign-in failed${type ? ` (${type})` : ''}.`);
  }
}

export interface GoogleAuthOptions {
  db: ExpenseDB;
  clientId?: string;
  loadGis?: () => Promise<GoogleOAuth2>;
  fetchFn?: typeof fetch;
  session?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  now?: () => number;
  isOnline?: () => boolean;
}

export function createGoogleAuth({
  db,
  clientId,
  loadGis = () => loadGoogleIdentity(),
  fetchFn = (...args) => fetch(...args),
  session = globalThis.sessionStorage,
  now = Date.now,
  isOnline = () => globalThis.navigator?.onLine ?? true,
}: GoogleAuthOptions) {
  let current: GoogleSession | null = null;

  function requestToken(gis: GoogleOAuth2, clientIdValue: string): Promise<TokenResponse> {
    return new Promise((resolve, reject) => {
      const client = gis.initTokenClient({
        client_id: clientIdValue,
        scope: DRIVE_FILE_SCOPE,
        callback: (response) =>
          response.error || !response.access_token
            ? reject(errorFor(response.error))
            : resolve(response),
        error_callback: (error) => reject(errorFor(error.type)),
      });
      // '' shows Google's account chooser and consent only when needed.
      client.requestAccessToken({ prompt: '' });
    });
  }

  async function lookupAccount(accessToken: string): Promise<GoogleAccount> {
    let email: unknown;
    let displayName: unknown;
    try {
      const response = await fetchFn(DRIVE_ABOUT_URL, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (response.ok) {
        const body = (await response.json()) as {
          user?: { emailAddress?: unknown; displayName?: unknown };
        };
        email = body.user?.emailAddress;
        displayName = body.user?.displayName;
      }
    } catch {
      // handled below
    }
    if (typeof email !== 'string' || !email.includes('@')) {
      throw new GoogleAuthError(
        'account-lookup-failed',
        "Signed in, but couldn't read the Google account. Try again.",
      );
    }
    return {
      email,
      displayName: typeof displayName === 'string' ? displayName : '',
      connectedAt: new Date(now()).toISOString(),
    };
  }

  return {
    /** False when this build has no OAuth client ID (see README → Google sign-in). */
    isConfigured: Boolean(clientId),

    /** Opens Google sign-in, asks for the drive.file scope and records the connected account. */
    async connect(): Promise<GoogleSession> {
      if (!clientId) {
        throw new GoogleAuthError(
          'not-configured',
          "Google sign-in isn't set up for this copy of the app. See the README.",
        );
      }
      if (!isOnline()) {
        throw new GoogleAuthError(
          'offline',
          'You are offline. Connect to the internet to sign in.',
        );
      }
      const gis = await loadGis();
      const token = await requestToken(gis, clientId);
      if (!gis.hasGrantedAllScopes(token, DRIVE_FILE_SCOPE)) {
        throw new GoogleAuthError(
          'scope-not-granted',
          'Google Drive access is needed to sync. Connect again and allow access to the files this app uses.',
        );
      }
      const accessToken = token.access_token!;
      const account = await lookupAccount(accessToken);
      current = {
        accessToken,
        expiresAt: now() + Number(token.expires_in ?? 3600) * 1000,
        account,
      };
      session?.setItem(SESSION_STORAGE_KEY, JSON.stringify(current));
      await db.settings.put({ key: ACCOUNT_SETTING_KEY, value: account });
      return current;
    },

    /** The current access token, if it hasn't expired (1 minute margin). */
    getSession(): GoogleSession | null {
      if (!current) {
        try {
          const saved = session?.getItem(SESSION_STORAGE_KEY);
          current = saved ? (JSON.parse(saved) as GoogleSession) : null;
        } catch {
          current = null;
        }
      }
      if (current && current.expiresAt - 60_000 <= now()) {
        current = null;
        session?.removeItem(SESSION_STORAGE_KEY);
      }
      return current;
    },

    /** Forgets the account on this device and revokes the token when possible. */
    async disconnect(): Promise<void> {
      const token = this.getSession()?.accessToken;
      current = null;
      session?.removeItem(SESSION_STORAGE_KEY);
      await db.settings.delete(ACCOUNT_SETTING_KEY);
      if (token && isOnline()) {
        try {
          const gis = await loadGis();
          await new Promise<void>((done) => gis.revoke(token, done));
        } catch {
          // The token expires within the hour anyway.
        }
      }
    },
  };
}

export type GoogleAuth = ReturnType<typeof createGoogleAuth>;
