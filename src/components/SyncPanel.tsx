import { useLiveQuery } from 'dexie-react-hooks';
import { SYNC_STATE_KEY } from '../db/device';
import type { ExpenseDB } from '../db/schema';
import { useSyncEngine } from '../hooks/useSyncEngine';
import type { SyncEngine, SyncOutcome } from '../sync/engine';

export interface SyncPanelProps {
  database: ExpenseDB;
  engine: SyncEngine;
}

function describe(outcome: SyncOutcome | null): string | null {
  if (!outcome) return null;
  switch (outcome.kind) {
    case 'synced':
      return `Up to date: ${outcome.uploaded} sent, ${outcome.downloaded} received.`;
    case 'skipped':
      return outcome.reason === 'offline'
        ? 'Offline: changes will sync when you are back online.'
        : outcome.reason === 'sign-in-needed'
          ? 'Sign in to Google again to sync.'
          : null;
    case 'failed':
      return outcome.error instanceof Error ? outcome.error.message : 'Sync failed.';
  }
}

/** Sync settings (03-design §7.2 Settings → Sync): last sync and "Sync now" (FR-08). */
export function SyncPanel({ database, engine }: SyncPanelProps) {
  const state = useSyncEngine(engine);
  const sync = useLiveQuery(() => database.syncState.get(SYNC_STATE_KEY), [database]);
  if (!sync?.householdRef) return null;

  const lastSync = sync.lastSyncAt
    ? new Date(sync.lastSyncAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
    : 'Never';
  const message = describe(state.last);

  return (
    <section className="panel" aria-labelledby="sync-panel-title">
      <h2 id="sync-panel-title">Sync</h2>
      <dl>
        <div>
          <dt>Last synced</dt>
          <dd data-testid="last-sync">{lastSync}</dd>
        </div>
      </dl>
      <button
        type="button"
        className="button"
        disabled={state.running}
        onClick={() => void engine.sync('manual')}
      >
        {state.running ? 'Syncing…' : 'Sync now'}
      </button>
      {message && !state.running && (
        <p className={state.last?.kind === 'failed' ? 'error' : 'hint'} data-testid="sync-result">
          {message}
        </p>
      )}
    </section>
  );
}
