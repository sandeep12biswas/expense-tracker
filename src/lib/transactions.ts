import type { Category, MonthlyIncome, NeedWant, Transaction } from '../db/schema';
import type { Repo, RowInput } from '../db/repo';
import { toIsoDate } from './dates';
import { MoneyError, parseRupees, sumPaise, type Paise } from './money';

/** Today's local date as `YYYY-MM-DD` (not UTC: a 11 pm expense in India stays on its day). */
export function todayIso(now: Date = new Date()): string {
  return toIsoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/** `YYYY-MM` of a `YYYY-MM-DD` date. */
export function monthOf(iso: string): string {
  return iso.slice(0, 7);
}

export type TransactionKind = 'expense' | 'income';

/** What the add/edit form holds: text as typed, before validation. */
export interface TransactionFormValues {
  kind: TransactionKind;
  amount: string;
  date: string;
  categoryId: string;
  description: string;
  notes: string;
  /** Income only: include this credit in the month's income (FR-12, FR-31). */
  countAsIncome: boolean;
}

export type TransactionFormErrors = Partial<Record<keyof TransactionFormValues, string>>;

export type ValidationResult =
  { ok: true; amountPaise: Paise } | { ok: false; errors: TransactionFormErrors };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Amount is required and must be above ₹0; notes are optional (US-201 AC2). */
export function validateTransaction(values: TransactionFormValues): ValidationResult {
  const errors: TransactionFormErrors = {};
  let amountPaise = 0;
  if (values.amount.trim() === '') {
    errors.amount = 'Enter an amount';
  } else {
    try {
      amountPaise = parseRupees(values.amount);
      if (amountPaise <= 0) errors.amount = 'Enter an amount above ₹0';
    } catch (error) {
      if (!(error instanceof MoneyError)) throw error;
      errors.amount = 'Enter an amount like 456 or 1,250.50';
    }
  }
  if (!ISO_DATE.test(values.date)) errors.date = 'Pick a date';
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, amountPaise };
}

/** Paise as plain text for an input: `125050` → `'1250.50'`, `45600` → `'456'`. */
export function paiseToInput(paise: Paise): string {
  const rupees = Math.trunc(paise / 100);
  const fraction = paise % 100;
  return fraction === 0 ? String(rupees) : `${rupees}.${String(fraction).padStart(2, '0')}`;
}

/** Form values for editing an existing row (US-203). */
export function valuesFromTransaction(txn: Transaction): TransactionFormValues {
  const income = txn.direction === 'credit';
  return {
    kind: income ? 'income' : 'expense',
    amount: paiseToInput(txn.amountPaise),
    date: txn.date,
    categoryId: txn.categoryId ?? '',
    description: txn.description,
    notes: txn.notes,
    // An expense switched to income counts by default, like a new one.
    countAsIncome: income ? txn.countAsIncome : true,
  };
}

/**
 * Applies edited form values to an existing row (US-203): only the fields the form shows
 * change. Source, import batch, account, creator, recurring link and the Need/Want override
 * are kept.
 */
export function applyEdit(
  existing: Transaction,
  values: TransactionFormValues,
  amountPaise: Paise,
): RowInput<Transaction> {
  const edited = buildTransaction(values, amountPaise, {
    id: existing.id,
    deviceName: existing.createdBy,
  });
  // `hlc` and `updatedBy` are re-stamped by the repo on write.
  return {
    ...existing,
    date: edited.date,
    description: edited.description,
    amountPaise: edited.amountPaise,
    direction: edited.direction,
    categoryId: edited.categoryId,
    notes: edited.notes,
    countAsIncome: edited.countAsIncome,
  };
}

export interface NewTransactionContext {
  id: string;
  deviceName: string;
}

/** A manual expense (debit) or income (credit) row, ready for `repo.put`. */
export function buildTransaction(
  values: TransactionFormValues,
  amountPaise: Paise,
  { id, deviceName }: NewTransactionContext,
): RowInput<Transaction> {
  return {
    id,
    date: values.date,
    description: values.description.trim(),
    amountPaise,
    direction: values.kind === 'income' ? 'credit' : 'debit',
    categoryId: values.categoryId || null,
    needWantOverride: null,
    notes: values.notes.trim(),
    source: 'manual',
    importBatchId: null,
    account: '',
    dedupeHash: '',
    createdBy: deviceName,
    // Credits only (03-design §2.1).
    countAsIncome: values.kind === 'income' && values.countAsIncome,
    recurringId: null,
    recurringPeriod: null,
  };
}

/**
 * The Need/Want a transaction counts as: its override, else its category's kind. Uncategorized
 * spending counts as Want (04-ui-design §4 CategoryTable).
 */
export function effectiveKind(
  txn: Pick<Transaction, 'needWantOverride' | 'categoryId'>,
  categories: ReadonlyMap<string, Pick<Category, 'kind'>>,
): NeedWant {
  if (txn.needWantOverride) return txn.needWantOverride;
  const category = txn.categoryId ? categories.get(txn.categoryId) : undefined;
  return category?.kind ?? 'want';
}

export interface MonthSummary {
  /** Debits, excluding transfer-type categories (FR-34). */
  spentPaise: Paise;
  needPaise: Paise;
  wantPaise: Paise;
  /** Number of active transactions in the month. */
  count: number;
}

/** Spending totals for a month's transactions (03-design §6). */
export function monthSummary(
  transactions: readonly Transaction[],
  categories: readonly Category[],
): MonthSummary {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const spending = transactions.filter(
    (t) =>
      !t.deleted &&
      t.direction === 'debit' &&
      !(t.categoryId && byId.get(t.categoryId)?.excludeFromSpend),
  );
  const need = spending.filter((t) => effectiveKind(t, byId) === 'need');
  const want = spending.filter((t) => effectiveKind(t, byId) === 'want');
  return {
    spentPaise: sumPaise(spending.map((t) => t.amountPaise)),
    needPaise: sumPaise(need.map((t) => t.amountPaise)),
    wantPaise: sumPaise(want.map((t) => t.amountPaise)),
    count: transactions.filter((t) => !t.deleted).length,
  };
}

/**
 * A month's income (03-design §6): the amount set for the month (US-401) if there is one, else
 * the active credits marked to count as income.
 */
export function monthIncome(
  transactions: readonly Transaction[],
  setIncome: Pick<MonthlyIncome, 'amountPaise' | 'deleted'> | undefined,
): Paise {
  if (setIncome && !setIncome.deleted) return setIncome.amountPaise;
  return sumPaise(
    transactions
      .filter((t) => !t.deleted && t.direction === 'credit' && t.countAsIncome)
      .map((t) => t.amountPaise),
  );
}

/** Active categories in display order (archived ones are hidden from pickers). */
export function pickableCategories(categories: readonly Category[]): Category[] {
  return categories
    .filter((c) => !c.deleted && !c.archived)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

/**
 * Delete with undo (US-204, FR-14). Deleting writes a tombstone straight away (queued for sync),
 * so the deletion holds even if the app closes; Undo writes the row back as active with a newer
 * HLC, so the restore wins on every device too.
 */
export async function deleteTransaction(
  repo: Pick<Repo, 'remove'>,
  id: string,
): Promise<Transaction> {
  return repo.remove('transactions', id);
}

export async function restoreTransaction(
  repo: Pick<Repo, 'put'>,
  latest: Transaction,
): Promise<Transaction> {
  return repo.put('transactions', { ...latest, deleted: false });
}
