import type { Category, NeedWant, Transaction } from '../db/schema';
import type { RowInput } from '../db/repo';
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

/** What the add/edit form holds: text as typed, before validation. */
export interface ExpenseFormValues {
  amount: string;
  date: string;
  categoryId: string;
  description: string;
  notes: string;
}

export type ExpenseFormErrors = Partial<Record<keyof ExpenseFormValues, string>>;

export type ValidationResult =
  { ok: true; amountPaise: Paise } | { ok: false; errors: ExpenseFormErrors };

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Amount is required and must be above ₹0; notes are optional (US-201 AC2). */
export function validateExpense(values: ExpenseFormValues): ValidationResult {
  const errors: ExpenseFormErrors = {};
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

export interface NewTransactionContext {
  id: string;
  deviceName: string;
}

/** A manual expense row, ready for `repo.put`. */
export function buildExpense(
  values: ExpenseFormValues,
  amountPaise: Paise,
  { id, deviceName }: NewTransactionContext,
): RowInput<Transaction> {
  return {
    id,
    date: values.date,
    description: values.description.trim(),
    amountPaise,
    direction: 'debit',
    categoryId: values.categoryId || null,
    needWantOverride: null,
    notes: values.notes.trim(),
    source: 'manual',
    importBatchId: null,
    account: '',
    dedupeHash: '',
    createdBy: deviceName,
    countAsIncome: false,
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

/** Active categories in display order (archived ones are hidden from pickers). */
export function pickableCategories(categories: readonly Category[]): Category[] {
  return categories
    .filter((c) => !c.deleted && !c.archived)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}
