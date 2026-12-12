import { useLiveQuery } from 'dexie-react-hooks';
import { useId, useState } from 'react';
import { SYNC_STATE_KEY } from '../db/device';
import type { ExpenseDB } from '../db/schema';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useSyncEngine } from '../hooks/useSyncEngine';
import type { SyncEngine } from '../sync/engine';
import { GoogleAuthError, type GoogleAuth } from '../sync/googleAuth';
import { statusLabel, syncStatus, type SyncStatus } from '../sync/status';

export interface SyncBadgeProps {
  database: ExpenseDB;
  engine: SyncEngine;
  auth: GoogleAuth;
}

const ICONS: Record<SyncStatus['kind'], string> = {
  'not-syncing': '○',
  synced: '✓',
  pending: '↑',
  syncing: '↻',
  offline: '⊘',
  'sign-in-needed': '🔑',
  error: '⚠',
};

const time = (ms: number) =>
  new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

/** The always-visible sync status (FR-07). Sign-in needed and Error explain what to do next. */
export function SyncBadge({ database, engine, auth }: SyncBadgeProps) {
  const state = useSyncEngine(engine);
  const online = useOnlineStatus();
  const pending = useLiveQuery(() => database.outbox.count(), [database]) ?? 0;
  const inHousehold =
    useLiveQuery(
      async () => Boolean((await database.syncState.get(SYNC_STATE_KEY))?.householdRef),
      [database],
    ) ?? false;
  const status = syncStatus({ inHousehold, online, pending, engine: state });
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const detailsId = useId();
  const explains = status.kind === 'sign-in-needed' || status.kind === 'error';

  async function signIn() {
    setBusy(true);
    setProblem(null);
    try {
      await auth.connect();
      setOpen(false);
      await engine.sync('manual');
    } catch (cause) {
      setProblem(cause instanceof GoogleAuthError ? cause.message : 'Sign-in failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function retry() {
    setOpen(false);
    await engine.sync('manual');
  }

  return (
    <div className="sync-badge-wrap">
      <button
        type="button"
        className={`sync-badge sync-${status.kind}`}
        data-testid="sync-badge"
        aria-label={`Sync status: ${statusLabel(status)}`}
        aria-expanded={explains ? open && explains : undefined}
        aria-controls={explains ? detailsId : undefined}
        onClick={() => setOpen((value) => (explains ? !value : false))}
      >
        <span aria-hidden="true" className={status.kind === 'syncing' ? 'spin' : undefined}>
          {ICONS[status.kind]}
        </span>{' '}
        {statusLabel(status)}
      </button>
      {explains && open && (
        <div className="sync-details" id={detailsId} role="dialog" aria-label="Sync help">
          {status.kind === 'sign-in-needed' ? (
            <>
              <p>
                Your Google sign-in has expired (it lasts about an hour). Your changes are safe on
                this device and will sync as soon as you sign in again.
              </p>
              <button
                type="button"
                className="button primary"
                disabled={busy}
                onClick={() => void signIn()}
              >
                Sign in to Google
              </button>
            </>
          ) : (
            <>
              <p>Sync didn&apos;t work: {status.message}</p>
              <p className="hint">
                Your changes are safe on this device.{' '}
                {status.retryAt
                  ? `The app will try again by itself at ${time(status.retryAt)}.`
                  : 'The app will try again by itself.'}{' '}
                If it keeps failing, check your internet connection and that the household folder is
                still shared with you in Google Drive.
              </p>
              <button type="button" className="button" onClick={() => void retry()}>
                Try again now
              </button>
            </>
          )}
          {problem && (
            <p className="error" role="alert">
              {problem}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
