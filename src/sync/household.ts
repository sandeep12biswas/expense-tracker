import { SYNC_STATE_KEY, getSyncState } from '../db/device';
import type { ExpenseDB, HouseholdRef } from '../db/schema';
import { DEFAULT_HOUSEHOLD_NAME, type SyncProvider } from './provider';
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
  const state = await getSyncState(db);
  if (state.householdRef) {
    throw new HouseholdError(
      `This device is already in the household "${state.householdRef.name}".`,
    );
  }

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
