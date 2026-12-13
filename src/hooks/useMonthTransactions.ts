import { useLiveQuery } from 'dexie-react-hooks';
import { transactionsInMonth } from '../db/queries';
import type { ExpenseDB, Transaction } from '../db/schema';

/** A month's active transactions, newest first, kept live; `undefined` while loading. */
export function useMonthTransactions(
  database: ExpenseDB,
  month: string,
): Transaction[] | undefined {
  return useLiveQuery(
    async () =>
      (await transactionsInMonth(database, month)).sort(
        (a, b) => b.date.localeCompare(a.date) || b.hlc.localeCompare(a.hlc),
      ),
    [database, month],
  );
}
