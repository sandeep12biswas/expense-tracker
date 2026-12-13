import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { transactionsInMonth } from '../../src/db/queries';
import type { ExpenseDB, Transaction } from '../../src/db/schema';
import { generateTransactions } from '../perf/generate';
import { freshDbName, openDb } from './dbHelpers';

describe('transactionsInMonth', () => {
  let db: ExpenseDB;
  let rows: Transaction[];

  beforeEach(async () => {
    db = openDb(freshDbName());
    rows = generateTransactions({ count: 2000, endMonth: '2027-01', months: 12 });
    await db.transactions.bulkPut(rows);
  });
  afterEach(async () => {
    await db.delete();
  });

  it('returns exactly the non-deleted transactions of that month', async () => {
    const expected = rows
      .filter((t) => t.date.startsWith('2027-01-') && !t.deleted)
      .map((t) => t.id)
      .sort();
    const actual = (await transactionsInMonth(db, '2027-01')).map((t) => t.id).sort();
    expect(expected.length).toBeGreaterThan(100);
    expect(actual).toEqual(expected);
  });

  it('includes the first and last day of the month and nothing either side', async () => {
    await db.transactions.bulkPut([
      { ...rows[0]!, id: 'first', date: '2027-02-01', deleted: false },
      { ...rows[0]!, id: 'last', date: '2027-02-28', deleted: false },
      { ...rows[0]!, id: 'before', date: '2027-01-31', deleted: false },
      { ...rows[0]!, id: 'after', date: '2027-03-01', deleted: false },
    ]);
    const ids = (await transactionsInMonth(db, '2027-02')).map((t) => t.id);
    expect(ids.sort()).toEqual(['first', 'last']);
  });

  it('rejects a malformed month', async () => {
    await expect(transactionsInMonth(db, '2027-1')).rejects.toThrow(RangeError);
    await expect(transactionsInMonth(db, '2027-13')).rejects.toThrow(RangeError);
  });

  // Documents why the query filters tombstones itself: booleans are not valid IndexedDB keys.
  it('cannot use the deleted or [date+deleted] indexes: they hold no rows', async () => {
    expect(await db.transactions.count()).toBe(2000);
    expect(await db.transactions.orderBy('[date+deleted]').count()).toBe(0);
    expect(await db.transactions.orderBy('deleted').count()).toBe(0);
    await expect(
      db.transactions
        .where('deleted')
        .equals(false as never)
        .count(),
    ).rejects.toThrow(/DataError|not a valid key/i);
  });
});

describe('generateTransactions', () => {
  it('is deterministic and uses integer paise', () => {
    const a = generateTransactions({ count: 500, endMonth: '2027-01' });
    const b = generateTransactions({ count: 500, endMonth: '2027-01' });
    expect(a).toEqual(b);
    expect(a.every((t) => Number.isSafeInteger(t.amountPaise) && t.amountPaise > 0)).toBe(true);
    expect(a.every((t) => /^\d{4}-\d{2}-\d{2}$/.test(t.date) && t.date <= '2027-01-31')).toBe(true);
  });
});
