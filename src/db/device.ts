import type { ExpenseDB, SyncState } from './schema';

export const SYNC_STATE_KEY = 'device';
export const DEFAULT_DEVICE_NAME = 'This device';

/** 8 lowercase hex characters, used in HLCs and Drive folder names. */
export function newDeviceId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Returns this device's sync bookkeeping, creating it (and the device id) on first launch. */
export function getSyncState(db: ExpenseDB): Promise<SyncState> {
  return db.transaction('rw', db.syncState, async () => {
    const existing = await db.syncState.get(SYNC_STATE_KEY);
    if (existing) {
      return existing;
    }
    const created: SyncState = {
      key: SYNC_STATE_KEY,
      deviceId: newDeviceId(),
      deviceName: DEFAULT_DEVICE_NAME,
      householdRef: null,
      nextBatchSeq: 1,
      cursors: {},
      lastSyncAt: null,
      lastError: null,
      hlcLast: null,
    };
    await db.syncState.add(created);
    return created;
  });
}
