import { useId, useState } from 'react';
import type { ExpenseDB } from '../db/schema';
import { useSyncStatus } from '../hooks/useSyncStatus';
import type { SyncEngine } from '../sync/engine';
import { GoogleAuthError, type GoogleAuth } from '../sync/googleAuth';
import { statusLabel } from '../sync/status';
import { SyncStatusIcon } from './SyncStatusIcon';

export interface SyncBadgeProps {
  database: ExpenseDB;
  engine: SyncEngine;
  auth: GoogleAuth;
}

const time = (ms: number) =>
  new Date(ms).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });

/** The always-visible sync status (FR-07). Sign-in needed and Error explain what to do next. */
export function SyncBadge({ database, engine, auth }: SyncBadgeProps) {
  const status = useSyncStatus(database, engine);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const detailsId = useId();
  const explains = status.kind === 'sign-in-needed' || status.kind === 'error';
  /** Synced and Pending: tapping the badge is "Sync now" (FR-08, UI design §SyncBadge). */
  const syncsOnTap = status.kind === 'synced' || status.kind === 'pending';
  const [announcement, setAnnouncement] = useState('');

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

  /** "Sync now": the badge shows Syncing, then the result, which is also announced. */
  async function syncNow() {
    setOpen(false);
    setAnnouncement('');
    const outcome = await engine.sync('manual');
    setAnnouncement(
      outcome.kind === 'synced'
        ? 'Sync complete.'
        : outcome.kind === 'failed'
          ? 'Sync failed. Tap the sync status for details.'
          : outcome.reason === 'offline'
            ? 'You are offline. Changes will sync when you are back online.'
            : outcome.reason === 'sign-in-needed'
              ? 'Sign in to Google again to sync.'
              : '',
    );
  }

  return (
    <div className="sync-badge-wrap">
      <button
        type="button"
        className={`sync-badge sync-${status.kind}`}
        data-testid="sync-badge"
        aria-label={`Sync status: ${statusLabel(status)}${syncsOnTap ? '. Tap to sync now' : ''}`}
        title={syncsOnTap ? 'Sync now' : undefined}
        aria-expanded={explains ? open : undefined}
        aria-controls={explains ? detailsId : undefined}
        disabled={status.kind === 'syncing'}
        onClick={() => {
          if (syncsOnTap) void syncNow();
          else if (explains) setOpen((value) => !value);
        }}
      >
        <SyncStatusIcon kind={status.kind} />
        {statusLabel(status)}
      </button>
      <span className="visually-hidden" role="status" aria-live="polite">
        {announcement}
      </span>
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
              <button type="button" className="button" onClick={() => void syncNow()}>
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
