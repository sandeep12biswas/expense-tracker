import { SYNC_STATE_KEY, getSyncState } from '../db/device';
import { SYNCED_TABLES, type ExpenseDB, type SyncedTableName } from '../db/schema';
import { formatHlc, parseHlc, receiveHlc } from './hlc';
import { SYNC_SCHEMA, type Change, type ChangeBatch, type SyncProvider } from './provider';

export interface PullResult {
  /** Batch files downloaded and applied. */
  batches: number;
  /** Changes read from those batches. */
  changes: number;
  /** Changes that replaced or added a local row (the rest were older than what we had). */
  applied: number;
  /** Changes skipped because they were malformed. */
  skipped: number;
}

/** A batch file that can't be applied; the pull stops so it is retried, never skipped. */
export class BatchFormatError extends Error {
  override name = 'BatchFormatError';
}

const TABLES = new Set<string>(SYNCED_TABLES);

function isValidHlc(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    parseHlc(value);
    return true;
  } catch {
    return false;
  }
}

/** A change that can safely be written: a known table and a row with an id and a valid HLC. */
function isValidChange(change: unknown): change is Change {
  const c = change as Partial<Change> | null;
  if (typeof c !== 'object' || c === null || typeof c.table !== 'string' || !TABLES.has(c.table)) {
    return false;
  }
  const row = c.row as Partial<Change['row']> | undefined;
  return (
    typeof row === 'object' &&
    row !== null &&
    typeof row.id === 'string' &&
    row.id.length > 0 &&
    isValidHlc(row.hlc) &&
    typeof row.deleted === 'boolean'
  );
}

function checkBatch(value: unknown, deviceId: string, seq: number): ChangeBatch {
  const batch = value as Partial<ChangeBatch> | null;
  if (
    typeof batch !== 'object' ||
    batch === null ||
    batch.schema !== SYNC_SCHEMA ||
    batch.deviceId !== deviceId ||
    batch.seq !== seq ||
    !Array.isArray(batch.changes)
  ) {
    throw new BatchFormatError(`Batch ${seq} from device ${deviceId} could not be read.`);
  }
  return batch as ChangeBatch;
}

/**
 * Downloads and applies every other device's batch files that this device hasn't applied yet
 * (03-design §4.4). Each batch is merged and its cursor advanced in one transaction, so an
 * interrupted pull resumes where it stopped. The newer HLC wins; ties are impossible because
 * HLCs contain the device id, so every device ends with the same rows.
 */
export async function pullAll(
  db: ExpenseDB,
  provider: SyncProvider,
  now: () => number = Date.now,
): Promise<PullResult> {
  const result: PullResult = { batches: 0, changes: 0, applied: 0, skipped: 0 };
  const state = await getSyncState(db);
  const household = state.householdRef;
  if (!household) throw new Error('This device has not joined a household');

  for (const device of await provider.listDevices(household)) {
    if (device.deviceId === state.deviceId) continue;
    const { cursors } = await getSyncState(db);
    const after = cursors[device.deviceId] ?? 0;
    const batches = (await provider.listBatches(device.folderId)).filter((b) => b.seq > after);

    for (const { seq, fileId } of batches) {
      const batch = checkBatch(await download(provider, fileId), device.deviceId, seq);
      const valid = batch.changes.filter(isValidChange);
      const applied = await mergeBatch(db, device.deviceId, seq, valid, now);
      result.batches += 1;
      result.changes += batch.changes.length;
      result.applied += applied;
      result.skipped += batch.changes.length - valid.length;
    }
  }
  return result;
}

/** Downloads a batch; a file that isn't JSON is a format problem, not a network one. */
async function download(provider: SyncProvider, fileId: string): Promise<unknown> {
  try {
    return await provider.readBatch(fileId);
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

/**
 * The merge rule (03-design §4.4): a change replaces the local row only if its HLC is newer.
 * It is commutative, associative and idempotent, so applying the same changes in any order, any
 * number of times, gives the same rows on every device. A deletion is a row with `deleted: true`
 * and follows the same rule. Returns the newest HLC seen and how many rows changed. Call inside a
 * transaction that covers the synced tables.
 */
export async function applyChanges(
  db: ExpenseDB,
  changes: readonly Change[],
): Promise<{ applied: number; newest: string | null }> {
  let applied = 0;
  let newest: string | null = null;
  for (const { table, row } of changes) {
    const local = (await db.table(table as SyncedTableName).get(row.id)) as
      { hlc: string } | undefined;
    if (!local || row.hlc > local.hlc) {
      await db.table(table).put(row);
      applied += 1;
    }
    if (!newest || row.hlc > newest) newest = row.hlc;
  }
  return { applied, newest };
}

async function mergeBatch(
  db: ExpenseDB,
  deviceId: string,
  seq: number,
  changes: Change[],
  now: () => number,
): Promise<number> {
  const tables = SYNCED_TABLES.map((t) => db.table(t));
  return db.transaction('rw', [...tables, db.syncState], async () => {
    const { applied, newest } = await applyChanges(db, changes);
    const state = await getSyncState(db);
    const local = state.hlcLast ? parseHlc(state.hlcLast) : null;
    await db.syncState.update(SYNC_STATE_KEY, {
      cursors: { ...state.cursors, [deviceId]: seq },
      // HLC receive (§4.1): later local writes sort after everything seen, even with a slow clock.
      ...(newest && {
        hlcLast: formatHlc(receiveHlc(local, parseHlc(newest), now(), state.deviceId)),
      }),
    });
    return applied;
  });
}
