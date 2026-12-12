import { ExpenseDB } from '../../src/db/schema';

let counter = 0;

/** A fresh, isolated database (fake-indexeddb) for one test. */
export function freshDbName(): string {
  counter += 1;
  return `test-db-${counter}-${Math.random().toString(36).slice(2)}`;
}

export function openDb(name: string): ExpenseDB {
  return new ExpenseDB(name);
}

/** Simulates an app restart: close every connection, then open a new instance on the same store. */
export async function restart(db: ExpenseDB): Promise<ExpenseDB> {
  const name = db.name;
  db.close();
  const reopened = new ExpenseDB(name);
  await reopened.open();
  return reopened;
}
