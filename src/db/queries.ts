import type { ExpenseDB, Transaction } from './schema';

const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Active (non-deleted) transactions dated within a month, `YYYY-MM`.
 *
 * Uses the `date` index for the range and filters tombstones in memory. IndexedDB can't index
 * booleans, so the `deleted` and `[date+deleted]` indexes in the v1 schema hold no rows and
 * must not be queried.
 */
export function transactionsInMonth(db: ExpenseDB, month: string): Promise<Transaction[]> {
  if (!MONTH_KEY.test(month)) {
    return Promise.reject(new RangeError(`Not a YYYY-MM month: ${month}`));
  }
  return db.transactions
    .where('date')
    .between(`${month}-01`, `${month}-31`, true, true)
    .filter((t) => !t.deleted)
    .toArray();
}
