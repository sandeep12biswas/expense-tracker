import { SYNC_STATE_KEY, getSyncState } from '../db/device';
import { SYNCED_TABLES, type ExpenseDB, type HouseholdRef } from '../db/schema';
import { SEED_SETTING_KEY, seedDefaults } from '../db/seed';
import { DEFAULT_HOUSEHOLD_NAME, type SyncProvider } from './provider';
import { pullAll } from './pull';
import { pushOutbox } from './push';

export class HouseholdError extends Error {
  override name = 'HouseholdError';
}

/** Trims the name; falls back to `ExpenseTracker`; refuses names Drive users would trip over. */
export function normalizeHouseholdName(input: string): string {
  const name = input.trim().replace(/\s+/g, ' ') || DEFAULT_HOUSEHOLD_NAME;
  if (name.length > 100)
    throw new HouseholdError('The household name can be at most 100 characters.');
  if (/[\\/]/.test(name) || [...name].some((ch) => ch.charCodeAt(0) < 0x20)) {
    throw new HouseholdError('The household name cannot contain slashes or control characters.');
  }
  return name;
}

export interface CreateHouseholdResult {
  household: HouseholdRef;
  uploadedChanges: number;
  /** Set when the folder was created but the local data couldn't all be uploaded yet. */
  uploadError?: unknown;
}

/**
 * Creates the shared household folder in the owner's Drive (FR-02, 03-design §4.5) and uploads
 * the data already on this device. If the upload fails part-way, the household still exists and
 * the remaining changes stay in the outbox for the next sync.
 */
export async function createHousehold(
  db: ExpenseDB,
  provider: SyncProvider,
  input: { name: string; now?: () => Date },
): Promise<CreateHouseholdResult> {
  const now = input.now ?? (() => new Date());
  const name = normalizeHouseholdName(input.name);
  const state = await notInAHousehold(db);

  const household = await provider.createHousehold({
    name,
    householdId: crypto.randomUUID(),
    deviceId: state.deviceId,
    deviceName: state.deviceName,
    createdAt: now().toISOString(),
  });
  await db.syncState.update(SYNC_STATE_KEY, { householdRef: household });

  const pendingBefore = await db.outbox.count();
  try {
    const { changes } = await pushOutbox(db, provider, now);
    return { household, uploadedChanges: changes };
  } catch (uploadError) {
    return { household, uploadedChanges: pendingBefore - (await db.outbox.count()), uploadError };
  }
}

async function notInAHousehold(db: ExpenseDB) {
  const state = await getSyncState(db);
  if (state.householdRef) {
    throw new HouseholdError(
      `This device is already in the household "${state.householdRef.name}".`,
    );
  }
  return state;
}

/** What to do with changes made on this device before joining (03-design §4.5). */
export type LocalDataChoice = 'merge' | 'discard';

export interface JoinHouseholdResult {
  household: HouseholdRef;
  /** Changes downloaded from the household. */
  downloadedChanges: number;
  /** This device's earlier changes uploaded to the household ("merge"). */
  uploadedChanges: number;
  /** Set when the device joined but the download or upload didn't finish; the next sync resumes. */
  syncError?: unknown;
}

/**
 * Joins a household someone shared with this user (FR-03, 03-design §4.5): checks the folder,
 * deals with data already on the device, then downloads the household's data.
 */
export async function joinHousehold(
  db: ExpenseDB,
  provider: SyncProvider,
  input: { folderId: string; localData: LocalDataChoice; now?: () => Date },
): Promise<JoinHouseholdResult> {
  const now = input.now ?? (() => new Date());
  const state = await notInAHousehold(db);

  const household = await provider.joinHousehold({
    folderId: input.folderId,
    deviceId: state.deviceId,
    deviceName: state.deviceName,
    joinedAt: now().toISOString(),
  });
  if (input.localData === 'discard') await discardLocalData(db);

  // A device that joins again (same id) must not reuse the names of its earlier batch files:
  // the upload skips files that already exist.
  const ownBatches = await provider.listBatches(household.deviceFolderId);
  const nextFree = Math.max(0, ...ownBatches.map((b) => b.seq)) + 1;
  await db.syncState.update(SYNC_STATE_KEY, {
    householdRef: household,
    nextBatchSeq: Math.max(state.nextBatchSeq, nextFree),
  });

  let downloadedChanges = 0;
  const pendingBefore = await db.outbox.count();
  try {
    downloadedChanges = (await pullAll(db, provider)).changes;
    const { changes: uploadedChanges } = await pushOutbox(db, provider, now);
    return { household, downloadedChanges, uploadedChanges };
  } catch (syncError) {
    const uploadedChanges = pendingBefore - (await db.outbox.count());
    return { household, downloadedChanges, uploadedChanges, syncError };
  }
}

/** Removes every synced row and pending change, then restores the default categories. */
export async function discardLocalData(db: ExpenseDB): Promise<void> {
  const tables = SYNCED_TABLES.map((t) => db.table(t));
  await db.transaction('rw', [...tables, db.outbox, db.settings], async () => {
    for (const table of tables) await table.clear();
    await db.outbox.clear();
    await db.settings.delete(SEED_SETTING_KEY);
  });
  await seedDefaults(db);
}
