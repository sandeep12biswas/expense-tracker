import type { HouseholdRef, SyncedTableName, SyncedTables } from '../db/schema';

export const SYNC_SCHEMA = 1;
/** Up to 500 changes per batch file (03-design §4.2). */
export const MAX_BATCH_CHANGES = 500;
export const DEFAULT_HOUSEHOLD_NAME = 'ExpenseTracker';

/** `household.json` (03-design §4.2). */
export interface HouseholdManifest {
  schema: typeof SYNC_SCHEMA;
  householdId: string;
  name: string;
  createdAt: string;
  devices: Record<string, { name: string; joinedAt: string }>;
}

export interface Change<K extends SyncedTableName = SyncedTableName> {
  table: K;
  row: SyncedTables[K];
}

/** `devices/<deviceId>/<seq>.json`: immutable once written. */
export interface ChangeBatch {
  schema: typeof SYNC_SCHEMA;
  deviceId: string;
  seq: number;
  createdAt: string;
  changes: Change[];
}

/** `1` → `'000001.json'`. */
export function batchFileName(seq: number): string {
  if (!Number.isSafeInteger(seq) || seq < 1 || seq > 999_999) {
    throw new RangeError(`Invalid batch seq: ${seq}`);
  }
  return `${String(seq).padStart(6, '0')}.json`;
}

/** The cloud operations used so far; grows into 02-architecture §9's interface with sync. */
export interface SyncProvider {
  id: 'gdrive';
  createHousehold(input: {
    name: string;
    householdId: string;
    deviceId: string;
    deviceName: string;
    createdAt: string;
  }): Promise<HouseholdRef>;
  writeBatch(household: HouseholdRef, batch: ChangeBatch): Promise<void>;
}
