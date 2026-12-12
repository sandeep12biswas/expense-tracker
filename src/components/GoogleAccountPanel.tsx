import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import type { ExpenseDB } from '../db/schema';
import {
  ACCOUNT_SETTING_KEY,
  GoogleAuthError,
  type GoogleAccount,
  type GoogleAuth,
} from '../sync/googleAuth';

export interface GoogleAccountPanelProps {
  database: ExpenseDB;
  auth: GoogleAuth;
  /** Called after a successful sign-in, e.g. to sync straight away. */
  onConnected?: () => void;
}

/** Connect Google Drive (FR-01). Stand-in for Setup step 2 and Settings → Google account. */
export function GoogleAccountPanel({ database, auth, onConnected }: GoogleAccountPanelProps) {
  const account = useLiveQuery(
    async () =>
      (await database.settings.get(ACCOUNT_SETTING_KEY))?.value as GoogleAccount | undefined,
    [database],
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (cause) {
      setError(
        cause instanceof GoogleAuthError ? cause.message : 'Something went wrong. Try again.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel" aria-labelledby="google-panel-title">
      <h2 id="google-panel-title">Google Drive</h2>
      {account ? (
        <div className="row">
          <p data-testid="google-account">
            Connected as <strong>{account.email}</strong>
          </p>
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() => run(() => auth.disconnect())}
          >
            Disconnect
          </button>
        </div>
      ) : (
        <>
          <p className="hint">
            Sync through your own Google Drive. The app can only see files it creates.
          </p>
          <button
            type="button"
            className="button primary"
            disabled={busy || !auth.isConfigured}
            onClick={() =>
              run(async () => {
                await auth.connect();
                onConnected?.();
              })
            }
          >
            {busy ? 'Connecting…' : 'Connect Google Drive'}
          </button>
          {!auth.isConfigured && (
            <p className="hint">
              Google sign-in isn&apos;t set up for this copy of the app. See the README.
            </p>
          )}
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
