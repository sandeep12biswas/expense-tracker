import { useLiveQuery } from 'dexie-react-hooks';
import type { Category, ExpenseDB } from '../db/schema';
import { pickableCategories } from '../lib/transactions';

/** Active categories in display order, kept live. */
export function useCategories(database: ExpenseDB): Category[] {
  return (
    useLiveQuery(async () => pickableCategories(await database.categories.toArray()), [database]) ??
    []
  );
}
