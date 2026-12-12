import { isPaise } from '../lib/money';
import { formatHlc, parseHlc, tickHlc, type Hlc } from '../sync/hlc';
import { SYNC_STATE_KEY, getSyncState } from './device';
import {
  db as appDb,
  type ExpenseDB,
  type SyncedRow,
  type SyncedTableName,
  type SyncedTables,
} from './schema';

/** What callers pass in: the repo stamps `hlc` and `updatedBy`; `deleted` defaults to false. */
export type RowInput<T extends SyncedRow> = Omit<T, 'hlc' | 'updatedBy' | 'deleted'> & {
  deleted?: boolean;
};

export class ValidationError extends Error {
  override name = 'ValidationError';
}

/** Money fields that may be `null` (optional EMI principal, FR-71). All others must be integers. */
const NULLABLE_PAISE = new Set(['principalPaise']);
/** Tables whose `amountPaise` must be strictly positive. */
const POSITIVE_AMOUNT = new Set<SyncedTableName>(['transactions', 'recurring']);

function validate(table: SyncedTableName, row: Record<string, unknown>): void {
  if (typeof row.id !== 'string' || row.id.length === 0) {
    throw new ValidationError(`${table}: id is required`);
  }
  for (const [field, value] of Object.entries(row)) {
    if (!field.endsWith('Paise')) continue;
    if (value === null && NULLABLE_PAISE.has(field)) continue;
    if (!isPaise(value)) {
      throw new ValidationError(
        `${table}.${field} must be a whole number of paise, got ${String(value)}`,
      );
    }
  }
  if (POSITIVE_AMOUNT.has(table) && !((row.amountPaise as number) > 0)) {
    throw new ValidationError(`${table}.amountPaise must be greater than 0`);
  }
}

export interface RepoOptions {
  /** Wall clock in ms; injected by tests. */
  now?: () => number;
}

/**
 * The single write path (03-design §3). Every change is written together with an outbox entry,
 * in one IndexedDB transaction, so a change can never be saved without being queued for sync.
 */
export function createRepo(db: ExpenseDB, { now = Date.now }: RepoOptions = {}) {
  async function write<K extends SyncedTableName>(
    table: K,
    rows: RowInput<SyncedTables[K]>[],
  ): Promise<SyncedTables[K][]> {
    for (const row of rows) {
      validate(table, row as Record<string, unknown>);
    }
    return db.transaction('rw', db.table(table), db.outbox, db.syncState, async () => {
      const state = await getSyncState(db);
      let clock: Hlc | null = state.hlcLast ? parseHlc(state.hlcLast) : null;
      const written: SyncedTables[K][] = [];
      for (const row of rows) {
        clock = tickHlc(clock, now(), state.deviceId);
        const hlc = formatHlc(clock);
        const full = {
          ...row,
          deleted: row.deleted ?? false,
          hlc,
          updatedBy: state.deviceName,
        } as SyncedTables[K];
        await db.table(table).put(full);
        await db.outbox.add({ table, rowId: full.id, row: full, hlc });
        written.push(full);
      }
      if (clock) {
        await db.syncState.update(SYNC_STATE_KEY, { hlcLast: formatHlc(clock) });
      }
      return written;
    });
  }

  return {
    /** Inserts or replaces one row and queues it for sync. */
    async put<K extends SyncedTableName>(
      table: K,
      row: RowInput<SyncedTables[K]>,
    ): Promise<SyncedTables[K]> {
      const [written] = await write(table, [row]);
      return written!;
    },

    /** Writes many rows in one transaction: all of them are saved and queued, or none are. */
    putMany<K extends SyncedTableName>(
      table: K,
      rows: RowInput<SyncedTables[K]>[],
    ): Promise<SyncedTables[K][]> {
      return rows.length === 0 ? Promise.resolve([]) : write(table, rows);
    },

    /** Marks a row deleted (a tombstone) and queues the deletion for sync. */
    remove<K extends SyncedTableName>(table: K, id: string): Promise<SyncedTables[K]> {
      return db.transaction('rw', db.table(table), db.outbox, db.syncState, async () => {
        const existing = (await db.table(table).get(id)) as SyncedTables[K] | undefined;
        if (!existing) {
          throw new ValidationError(`${table}: no row with id ${id}`);
        }
        const [written] = await write(table, [{ ...existing, deleted: true }]);
        return written!;
      });
    },
  };
}

export type Repo = ReturnType<typeof createRepo>;

/** The app's write path. UI code must never write to IndexedDB directly. */
export const repo = createRepo(appDb);

/** Number of local changes not yet uploaded. */
export function pendingChangeCount(db: ExpenseDB): Promise<number> {
  return db.outbox.count();
}
