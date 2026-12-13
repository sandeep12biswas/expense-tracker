import { useLiveQuery } from 'dexie-react-hooks';
import type { Category, ExpenseDB } from '../db/schema';
import { pickableCategories } from '../lib/transactions';

/** Every category, archived and deleted included (old rows keep their names), kept live. */
export function useAllCategories(database: ExpenseDB): Category[] {
  return useLiveQuery(() => database.categories.toArray(), [database]) ?? [];
}

/** Active categories in display order, kept live: the ones a picker offers. */
export function useCategories(database: ExpenseDB): Category[] {
  return pickableCategories(useAllCategories(database));
}
