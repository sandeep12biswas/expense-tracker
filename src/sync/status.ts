import type { SyncEngineState } from './engine';

/** What the sync badge shows (FR-07, 03-design §4.6). */
export type SyncStatus =
  | { kind: 'not-syncing' }
  | { kind: 'synced' }
  | { kind: 'pending'; count: number }
  | { kind: 'syncing' }
  | { kind: 'offline' }
  | { kind: 'sign-in-needed' }
  | { kind: 'error'; message: string; retryAt: number | null };

export interface SyncStatusInput {
  /** This device belongs to a household; otherwise nothing syncs (local-only, FR-09). */
  inHousehold: boolean;
  online: boolean;
  pending: number;
  engine: SyncEngineState;
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : 'Sync failed.';
}

/**
 * The one status to show. Order matters: what is happening now (Syncing) first, then what stops
 * sync (Offline, Sign-in needed, Error), then whether anything is waiting (Pending) or not (Synced).
 */
export function syncStatus({ inHousehold, online, pending, engine }: SyncStatusInput): SyncStatus {
  if (!inHousehold) return { kind: 'not-syncing' };
  if (engine.running) return { kind: 'syncing' };
  if (!online) return { kind: 'offline' };
  const last = engine.last;
  if (last?.kind === 'skipped' && last.reason === 'sign-in-needed')
    return { kind: 'sign-in-needed' };
  if (last?.kind === 'failed') {
    return { kind: 'error', message: errorMessage(last.error), retryAt: engine.retryAt };
  }
  if (pending > 0) return { kind: 'pending', count: pending };
  return { kind: 'synced' };
}

/** The badge text. */
export function statusLabel(status: SyncStatus): string {
  switch (status.kind) {
    case 'not-syncing':
      return 'Not syncing';
    case 'synced':
      return 'Synced';
    case 'pending':
      return `Pending (${status.count})`;
    case 'syncing':
      return 'Syncing';
    case 'offline':
      return 'Offline';
    case 'sign-in-needed':
      return 'Sign-in needed';
    case 'error':
      return 'Error';
  }
}
