import { describe, expect, it } from 'vitest';
import type { Category, Transaction } from '../../src/db/schema';
import {
  buildTransaction,
  effectiveKind,
  applyEdit,
  monthIncome,
  paiseToInput,
  valuesFromTransaction,
  monthOf,
  monthSummary,
  pickableCategories,
  todayIso,
  validateTransaction,
  type TransactionFormValues,
} from '../../src/lib/transactions';

const form = (over: Partial<TransactionFormValues> = {}): TransactionFormValues => ({
  kind: 'expense',
  amount: '456',
  date: '2027-01-05',
  categoryId: 'cat-groc',
  description: 'Vegetables',
  notes: '',
  countAsIncome: true,
  ...over,
});

function category(id: string, over: Partial<Category> = {}): Category {
  return {
    id,
    name: id,
    icon: '🛒',
    kind: 'need',
    monthlyBudgetPaise: 0,
    excludeFromSpend: false,
    sortOrder: 10,
    archived: false,
    hlc: 'h',
    deleted: false,
    updatedBy: 'x',
    ...over,
  };
}

function txn(over: Partial<Transaction>): Transaction {
  return {
    ...buildTransaction(form(), 100, { id: crypto.randomUUID(), deviceName: 'Phone' }),
    hlc: 'h',
    deleted: false,
    updatedBy: 'Phone',
    ...over,
  };
}

describe('validateTransaction (US-201 AC2)', () => {
  it('requires an amount', () => {
    expect(validateTransaction(form({ amount: '  ' }))).toEqual({
      ok: false,
      errors: { amount: 'Enter an amount' },
    });
  });

  it.each(['0', '0.00', '-5'])('rejects %s: the amount must be above ₹0', (amount) => {
    expect(validateTransaction(form({ amount }))).toEqual({
      ok: false,
      errors: { amount: 'Enter an amount above ₹0' },
    });
  });

  it.each(['abc', '12.345', '1e3'])('rejects %s as not a rupee amount', (amount) => {
    const result = validateTransaction(form({ amount }));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.amount).toMatch(/like 456/);
  });

  it.each([
    ['456', 45600],
    ['1,250.50', 125050],
    ['₹0.01', 1],
    [' 99.9 ', 9990],
  ])('accepts %s as %i paise', (amount, paise) => {
    expect(validateTransaction(form({ amount }))).toEqual({ ok: true, amountPaise: paise });
  });

  it('notes, description and category are optional', () => {
    expect(validateTransaction(form({ notes: '', description: '', categoryId: '' })).ok).toBe(true);
  });

  it('requires a date', () => {
    expect(validateTransaction(form({ date: '' }))).toEqual({
      ok: false,
      errors: { date: 'Pick a date' },
    });
  });
});

describe('buildTransaction', () => {
  it('builds a manual debit with trimmed text and no category when none is picked', () => {
    const row = buildTransaction(
      form({ description: '  Milk ', notes: ' weekly ', categoryId: '' }),
      4500,
      { id: 'id-1', deviceName: 'Phone' },
    );
    expect(row).toMatchObject({
      id: 'id-1',
      date: '2027-01-05',
      description: 'Milk',
      notes: 'weekly',
      amountPaise: 4500,
      direction: 'debit',
      categoryId: null,
      needWantOverride: null,
      source: 'manual',
      createdBy: 'Phone',
      countAsIncome: false,
    });
  });
});

describe('income and credits (US-202)', () => {
  it('AC1: income is stored as a credit, apart from expenses', () => {
    const row = buildTransaction(form({ kind: 'income', categoryId: 'seed-cat-income' }), 100, {
      id: 'i',
      deviceName: 'P',
    });
    expect(row.direction).toBe('credit');
    expect(row.categoryId).toBe('seed-cat-income');
  });

  it('AC2: countAsIncome is kept for credits and always false for expenses', () => {
    const ctx = { id: 'i', deviceName: 'P' };
    expect(buildTransaction(form({ kind: 'income' }), 1, ctx).countAsIncome).toBe(true);
    expect(
      buildTransaction(form({ kind: 'income', countAsIncome: false }), 1, ctx).countAsIncome,
    ).toBe(false);
    expect(buildTransaction(form({ kind: 'expense' }), 1, ctx).countAsIncome).toBe(false);
  });

  it('AC2: month income is the credits marked to count, unless income is set for the month', () => {
    const rows = [
      txn({ direction: 'credit', countAsIncome: true, amountPaise: 5000000 }),
      txn({ direction: 'credit', countAsIncome: true, amountPaise: 20000 }),
      txn({ direction: 'credit', countAsIncome: false, amountPaise: 99900 }), // a refund
      txn({ direction: 'credit', countAsIncome: true, amountPaise: 1, deleted: true }),
      txn({ direction: 'debit', amountPaise: 777 }),
    ];
    expect(monthIncome(rows, undefined)).toBe(5020000);
    expect(monthIncome(rows, { amountPaise: 8000000, deleted: false })).toBe(8000000);
    expect(monthIncome(rows, { amountPaise: 8000000, deleted: true })).toBe(5020000);
    expect(monthIncome([], undefined)).toBe(0);
  });
});

describe('editing (US-203)', () => {
  it.each([
    [45600, '456'],
    [125050, '1250.50'],
    [1, '0.01'],
    [10, '0.10'],
  ])('paiseToInput(%i) = %s, which parses back to the same paise', (paise, text) => {
    expect(paiseToInput(paise)).toBe(text);
    expect(validateTransaction(form({ amount: text }))).toEqual({ ok: true, amountPaise: paise });
  });

  it('fills the form from a row, income included', () => {
    const credit = txn({
      direction: 'credit',
      countAsIncome: false,
      categoryId: null,
      amountPaise: 8500000,
      description: 'Salary',
      notes: 'Dec',
    });
    expect(valuesFromTransaction(credit)).toEqual({
      kind: 'income',
      amount: '85000',
      date: '2027-01-05',
      categoryId: '',
      description: 'Salary',
      notes: 'Dec',
      countAsIncome: false,
    });
    expect(valuesFromTransaction(txn({})).kind).toBe('expense');
    expect(valuesFromTransaction(txn({})).countAsIncome).toBe(true);
  });

  it('changes only the fields the form shows and keeps the rest', () => {
    const existing = txn({
      id: 'keep',
      source: 'csv',
      importBatchId: 'batch-1',
      account: 'HDFC',
      dedupeHash: 'abc',
      createdBy: "Asha's Phone",
      needWantOverride: 'want',
      recurringId: 'r1',
      recurringPeriod: '2027-01',
    });
    const edited = applyEdit(
      existing,
      form({ kind: 'income', amount: '10', date: '2027-02-01', description: ' New ', notes: 'n' }),
      1000,
    );
    expect(edited).toMatchObject({
      id: 'keep',
      date: '2027-02-01',
      description: 'New',
      notes: 'n',
      amountPaise: 1000,
      direction: 'credit',
      countAsIncome: true,
      source: 'csv',
      importBatchId: 'batch-1',
      account: 'HDFC',
      dedupeHash: 'abc',
      createdBy: "Asha's Phone",
      needWantOverride: 'want',
      recurringId: 'r1',
      recurringPeriod: '2027-01',
    });
  });
});

describe('dates', () => {
  it('todayIso uses the local date, not UTC', () => {
    expect(todayIso(new Date(2027, 0, 5, 23, 30))).toBe('2027-01-05');
    expect(monthOf('2027-01-05')).toBe('2027-01');
  });
});

describe('effectiveKind and monthSummary', () => {
  const cats = [
    category('groc', { kind: 'need' }),
    category('fun', { kind: 'want' }),
    category('xfer', { kind: 'need', excludeFromSpend: true }),
  ];
  const byId = new Map(cats.map((c) => [c.id, c]));

  it('uses the override, else the category kind, else Want', () => {
    expect(effectiveKind({ categoryId: 'groc', needWantOverride: null }, byId)).toBe('need');
    expect(effectiveKind({ categoryId: 'groc', needWantOverride: 'want' }, byId)).toBe('want');
    expect(effectiveKind({ categoryId: null, needWantOverride: null }, byId)).toBe('want');
    expect(effectiveKind({ categoryId: 'gone', needWantOverride: null }, byId)).toBe('want');
  });

  it('totals debits by Need/Want, skipping credits, transfers and deleted rows', () => {
    const summary = monthSummary(
      [
        txn({ categoryId: 'groc', amountPaise: 10000 }),
        txn({ categoryId: 'fun', amountPaise: 2500 }),
        txn({ categoryId: null, amountPaise: 500 }),
        txn({ categoryId: 'xfer', amountPaise: 99999 }),
        txn({ direction: 'credit', amountPaise: 50000 }),
        txn({ categoryId: 'groc', amountPaise: 7777, deleted: true }),
      ],
      cats,
    );
    expect(summary).toEqual({ spentPaise: 13000, needPaise: 10000, wantPaise: 3000, count: 5 });
  });
});

describe('pickableCategories', () => {
  it('hides archived and deleted categories and sorts by sortOrder then name', () => {
    const result = pickableCategories([
      category('b', { sortOrder: 20 }),
      category('z', { sortOrder: 10, name: 'Zed' }),
      category('a', { sortOrder: 10, name: 'Alpha' }),
      category('old', { archived: true }),
      category('del', { deleted: true }),
    ]);
    expect(result.map((c) => c.id)).toEqual(['a', 'z', 'b']);
  });
});
