import { SYNC_STATE_KEY, getSyncState } from '../db/device';
import type { ExpenseDB } from '../db/schema';
import { MAX_BATCH_CHANGES, SYNC_SCHEMA, type ChangeBatch, type SyncProvider } from './provider';

export interface PushResult {
  batches: number;
  changes: number;
}

/**
 * Uploads the outbox as batch files (03-design §4.3). Each batch is deleted from the outbox and
 * `nextBatchSeq` advanced only after Drive confirms it, in one transaction, so a crash or a lost
 * response never loses or duplicates a change.
 */
export async function pushOutbox(
  db: ExpenseDB,
  provider: SyncProvider,
  now: () => Date = () => new Date(),
): Promise<PushResult> {
  const result: PushResult = { batches: 0, changes: 0 };
  for (;;) {
    const state = await getSyncState(db);
    if (!state.householdRef) throw new Error('This device has not joined a household');
    const entries = await db.outbox.orderBy('seq').limit(MAX_BATCH_CHANGES).toArray();
    if (entries.length === 0) return result;

    const batch: ChangeBatch = {
      schema: SYNC_SCHEMA,
      deviceId: state.deviceId,
      seq: state.nextBatchSeq,
      createdAt: now().toISOString(),
      changes: entries.map(({ table, row }) => ({ table, row })),
    };
    await provider.writeBatch(state.householdRef, batch);

    await db.transaction('rw', db.outbox, db.syncState, async () => {
      await db.outbox.bulkDelete(entries.map((e) => e.seq));
      await db.syncState.update(SYNC_STATE_KEY, { nextBatchSeq: batch.seq + 1 });
    });
    result.batches += 1;
    result.changes += entries.length;
  }
}
