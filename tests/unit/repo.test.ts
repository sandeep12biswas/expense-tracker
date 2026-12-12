import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getSyncState } from '../../src/db/device';
import { ValidationError, createRepo, pendingChangeCount, type RowInput } from '../../src/db/repo';
import type { Category, ExpenseDB, Recurring, Transaction } from '../../src/db/schema';
import { parseRupees } from '../../src/lib/money';
import { compareHlc } from '../../src/sync/hlc';
import { freshDbName, openDb, restart } from './dbHelpers';

function txn(overrides: Partial<RowInput<Transaction>> = {}): RowInput<Transaction> {
  return {
    id: crypto.randomUUID(),
    date: '2027-01-05',
    description: 'BIGBASKET',
    amountPaise: parseRupees('1,234.50'),
    direction: 'debit',
    categoryId: null,
    needWantOverride: null,
    notes: '',
    source: 'manual',
    importBatchId: null,
    account: 'HDFC Savings',
    dedupeHash: 'h',
    createdBy: 'This device',
    countAsIncome: false,
    recurringId: null,
    recurringPeriod: null,
    ...overrides,
  };
}

function category(overrides: Partial<RowInput<Category>> = {}): RowInput<Category> {
  return {
    id: crypto.randomUUID(),
    name: 'Groceries',
    icon: '🛒',
    kind: 'need',
    monthlyBudgetPaise: 800000,
    excludeFromSpend: false,
    sortOrder: 1,
    archived: false,
    ...overrides,
  };
}

function loan(overrides: Partial<RowInput<Recurring>> = {}): RowInput<Recurring> {
  return {
    id: crypto.randomUUID(),
    type: 'emi',
    name: 'HDFC Home Loan',
    categoryId: 'emi',
    amountPaise: 2500000,
    frequency: 'monthly',
    dueDay: 5,
    startDate: '2027-01-05',
    endDate: null,
    account: '',
    mode: 'confirm',
    matchKeyword: 'HDFC LTD',
    remindDaysBefore: 3,
    paused: false,
    lender: 'HDFC',
    tenureMonths: 240,
    principalPaise: null,
    annualRatePct: 8.6,
    notes: '',
    ...overrides,
  };
}

describe('repo', () => {
  let db: ExpenseDB;
  let clock: number;
  const now = () => clock;

  beforeEach(() => {
    db = openDb(freshDbName());
    clock = 1_765_012_345_678;
  });
  afterEach(async () => {
    await db.delete();
  });

  // AC3: every change is queued in the outbox in the same transaction as the row.
  describe('outbox (AC3)', () => {
    it('put writes the row and one outbox entry with the same HLC', async () => {
      const repo = createRepo(db, { now });
      const saved = await repo.put('transactions', txn());
      const { deviceId, deviceName } = await getSyncState(db);

      expect(saved.hlc).toBe(`0001765012345678-0000-${deviceId}`);
      expect(saved).toMatchObject({ deleted: false, updatedBy: deviceName });
      expect(await db.transactions.get(saved.id)).toEqual(saved);

      const outbox = await db.outbox.toArray();
      expect(outbox).toEqual([
        {
          seq: expect.any(Number),
          table: 'transactions',
          rowId: saved.id,
          row: saved,
          hlc: saved.hlc,
        },
      ]);
      expect(await pendingChangeCount(db)).toBe(1);
    });

    it('putMany writes every row and queues each one, in order', async () => {
      const repo = createRepo(db, { now });
      const rows = [txn(), txn(), txn()];
      const saved = await repo.putMany('transactions', rows);

      expect(await db.transactions.count()).toBe(3);
      const outbox = await db.outbox.orderBy('seq').toArray();
      expect(outbox.map((e) => e.rowId)).toEqual(rows.map((r) => r.id));
      expect(outbox.map((e) => e.hlc)).toEqual(saved.map((r) => r.hlc));
    });

    it('putMany with no rows writes nothing', async () => {
      await expect(createRepo(db, { now }).putMany('transactions', [])).resolves.toEqual([]);
      expect(await pendingChangeCount(db)).toBe(0);
    });

    it('remove writes a tombstone and queues the deletion', async () => {
      const repo = createRepo(db, { now });
      const saved = await repo.put('categories', category());
      clock += 1000;
      const removed = await repo.remove('categories', saved.id);

      expect(removed.deleted).toBe(true);
      expect(compareHlc(removed.hlc, saved.hlc)).toBe(1);
      expect((await db.categories.get(saved.id))?.deleted).toBe(true);
      const outbox = await db.outbox.orderBy('seq').toArray();
      expect(outbox).toHaveLength(2);
      expect(outbox[1]).toMatchObject({ rowId: saved.id, row: { deleted: true } });
    });

    it('remove of an unknown id fails without queuing anything', async () => {
      await expect(createRepo(db, { now }).remove('categories', 'nope')).rejects.toThrow(
        ValidationError,
      );
      expect(await pendingChangeCount(db)).toBe(0);
    });

    it('pending changes survive an app restart', async () => {
      const repo = createRepo(db, { now });
      const saved = await repo.putMany('transactions', [txn(), txn()]);
      await repo.put('categories', category());
      const before = await db.outbox.orderBy('seq').toArray();

      db = await restart(db);

      const after = await db.outbox.orderBy('seq').toArray();
      expect(after).toEqual(before);
      expect(after).toHaveLength(3);
      expect(await db.transactions.bulkGet(saved.map((r) => r.id))).toEqual(saved);
    });

    it('is atomic: a failure part-way through saves no rows and queues nothing', async () => {
      let calls = 0;
      const failingClock = () => {
        calls += 1;
        if (calls === 3) throw new Error('crash mid-write');
        return clock;
      };
      const repo = createRepo(db, { now: failingClock });
      await expect(repo.putMany('transactions', [txn(), txn(), txn()])).rejects.toThrow(
        'crash mid-write',
      );
      expect(await db.transactions.count()).toBe(0);
      expect(await pendingChangeCount(db)).toBe(0);
      expect((await getSyncState(db)).hlcLast).toBeNull();
    });

    it('timestamps keep increasing across writes and across a restart', async () => {
      const first = await createRepo(db, { now }).putMany('transactions', [txn(), txn()]);
      db = await restart(db);
      clock -= 60_000; // the device clock went backwards
      const later = await createRepo(db, { now }).put('transactions', txn());

      const hlcs = [...first.map((r) => r.hlc), later.hlc];
      expect([...hlcs].sort()).toEqual(hlcs);
      expect(new Set(hlcs).size).toBe(3);
      expect((await getSyncState(db)).hlcLast).toBe(later.hlc);
    });
  });

  // AC2: amounts are stored as integer paise; a float can never reach storage.
  describe('integer paise (AC2)', () => {
    it.each([
      ['a float', 1234.5],
      ['NaN', NaN],
      ['Infinity', Infinity],
      ['a string', '1234.50'],
      ['an unsafe integer', 2 ** 53],
    ])('rejects %s in transactions.amountPaise and writes nothing', async (_label, value) => {
      const repo = createRepo(db, { now });
      await expect(repo.put('transactions', txn({ amountPaise: value as number }))).rejects.toThrow(
        /transactions\.amountPaise must be a whole number of paise/,
      );
      expect(await db.transactions.count()).toBe(0);
      expect(await pendingChangeCount(db)).toBe(0);
    });

    it('rejects a float in any *Paise field, such as a category budget', async () => {
      await expect(
        createRepo(db, { now }).put('categories', category({ monthlyBudgetPaise: 99.99 })),
      ).rejects.toThrow(/categories\.monthlyBudgetPaise/);
    });

    it('rejects a float in a nullable money field, but accepts null', async () => {
      const repo = createRepo(db, { now });
      await expect(repo.put('recurring', loan({ principalPaise: 0.5 }))).rejects.toThrow(
        /recurring\.principalPaise/,
      );
      await expect(repo.put('recurring', loan({ principalPaise: null }))).resolves.toMatchObject({
        principalPaise: null,
      });
    });

    it('rejects null where money is required', async () => {
      await expect(
        createRepo(db, { now }).put('categories', category({ monthlyBudgetPaise: null as never })),
      ).rejects.toThrow(ValidationError);
    });

    it.each([0, -100])('rejects a transaction amount of %i (must be > 0)', async (value) => {
      await expect(
        createRepo(db, { now }).put('transactions', txn({ amountPaise: value })),
      ).rejects.toThrow(/greater than 0/);
    });

    it('rejects the whole batch when one row has a float amount', async () => {
      const repo = createRepo(db, { now });
      await expect(
        repo.putMany('transactions', [txn(), txn({ amountPaise: 10.5 }), txn()]),
      ).rejects.toThrow(ValidationError);
      expect(await db.transactions.count()).toBe(0);
      expect(await pendingChangeCount(db)).toBe(0);
    });

    it('requires an id', async () => {
      await expect(createRepo(db, { now }).put('transactions', txn({ id: '' }))).rejects.toThrow(
        /id is required/,
      );
    });

    it('stores and reads back amounts as exact integers', async () => {
      const repo = createRepo(db, { now });
      const saved = await repo.put('transactions', txn({ amountPaise: parseRupees('1.15') }));
      db = await restart(db);
      const stored = await db.transactions.get(saved.id);
      expect(stored?.amountPaise).toBe(115);
      expect(Number.isInteger(stored?.amountPaise)).toBe(true);
    });
  });
});
