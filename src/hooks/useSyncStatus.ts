import { useLiveQuery } from 'dexie-react-hooks';
import { SYNC_STATE_KEY } from '../db/device';
import type { ExpenseDB } from '../db/schema';
import type { SyncEngine } from '../sync/engine';
import { syncStatus, type SyncStatus } from '../sync/status';
import { useOnlineStatus } from './useOnlineStatus';
import { useSyncEngine } from './useSyncEngine';

/** The current sync status (FR-07), shared by the header badge and the sidebar card. */
export function useSyncStatus(database: ExpenseDB, engine: SyncEngine): SyncStatus {
  const state = useSyncEngine(engine);
  const online = useOnlineStatus();
  const pending = useLiveQuery(() => database.outbox.count(), [database]) ?? 0;
  const inHousehold =
    useLiveQuery(
      async () => Boolean((await database.syncState.get(SYNC_STATE_KEY))?.householdRef),
      [database],
    ) ?? false;
  return syncStatus({ inHousehold, online, pending, engine: state });
}
