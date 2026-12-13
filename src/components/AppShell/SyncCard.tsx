import type { ExpenseDB } from '../../db/schema';
import { useSyncStatus } from '../../hooks/useSyncStatus';
import type { SyncEngine } from '../../sync/engine';
import { statusLabel } from '../../sync/status';
import { SyncStatusIcon } from '../SyncStatusIcon';

const TONE: Record<string, string> = {
  synced: 'text-positive',
  pending: 'text-want-text',
  'sign-in-needed': 'text-warning-text',
  error: 'text-negative',
};

/** Sync status card at the bottom of the sidebar (04-ui-design §3); text only at lg. */
export function SyncCard({ database, engine }: { database: ExpenseDB; engine: SyncEngine }) {
  const status = useSyncStatus(database, engine);
  const label = statusLabel(status);
  return (
    <div
      data-testid="sync-card"
      title={label}
      className="flex items-center justify-center gap-2 rounded-[10px] bg-bg p-2.5 text-xs text-ink-2 lg:justify-start lg:px-3"
    >
      <span className={TONE[status.kind] ?? 'text-ink-3'}>
        <SyncStatusIcon kind={status.kind} />
      </span>
      <span className="sr-only lg:not-sr-only">{label}</span>
    </div>
  );
}
