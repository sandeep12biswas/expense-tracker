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

/** `'000001.json'` → `1`; anything else → null. */
export function batchSeqFromName(name: string): number | null {
  const match = /^(\d{6})\.json$/.exec(name);
  const seq = match ? Number(match[1]) : 0;
  return seq >= 1 ? seq : null;
}

/** The chosen folder is not a household: no readable, valid `household.json` (US-103 AC3). */
export class InvalidHouseholdError extends Error {
  override name = 'InvalidHouseholdError';
  constructor(detail: string) {
    super(
      `This folder isn't an Expense Tracker household (${detail}). Choose the folder your family shared with you — it holds a household.json file and a devices folder.`,
    );
  }
}

/** Checks a downloaded `household.json`; throws InvalidHouseholdError when it isn't one. */
export function parseManifest(value: unknown): HouseholdManifest {
  const m = value as Partial<HouseholdManifest> | null;
  if (typeof m !== 'object' || m === null || Array.isArray(m)) {
    throw new InvalidHouseholdError('household.json is not valid');
  }
  if (m.schema !== SYNC_SCHEMA) {
    throw new InvalidHouseholdError(
      typeof m.schema === 'number' && m.schema > SYNC_SCHEMA
        ? 'it was made by a newer version of the app; update this app first'
        : 'household.json is not valid',
    );
  }
  if (typeof m.householdId !== 'string' || !m.householdId || typeof m.name !== 'string') {
    throw new InvalidHouseholdError('household.json is not valid');
  }
  const devices =
    typeof m.devices === 'object' && m.devices !== null && !Array.isArray(m.devices)
      ? m.devices
      : {};
  return {
    schema: SYNC_SCHEMA,
    householdId: m.householdId,
    name: m.name,
    createdAt: typeof m.createdAt === 'string' ? m.createdAt : '',
    devices,
  };
}

/** A remote device's folder in `devices/`. */
export interface RemoteDevice {
  deviceId: string;
  folderId: string;
}

/** A batch file in a device folder. */
export interface RemoteBatch {
  seq: number;
  fileId: string;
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
  /**
   * Opens a household someone shared (US-103): validates `household.json`, creates (or finds)
   * `devices/<deviceId>/` and records this device in the manifest.
   */
  joinHousehold(input: {
    folderId: string;
    deviceId: string;
    deviceName: string;
    joinedAt: string;
  }): Promise<HouseholdRef>;
  writeBatch(household: HouseholdRef, batch: ChangeBatch): Promise<void>;
  /** Every device folder in `devices/`, including this device's. */
  listDevices(household: HouseholdRef): Promise<RemoteDevice[]>;
  /** Batch files in a device folder, ordered by seq. */
  listBatches(deviceFolderId: string): Promise<RemoteBatch[]>;
  /** Downloads one batch file's JSON (not yet validated). */
  readBatch(fileId: string): Promise<unknown>;
}
