import { describe, expect, it } from 'vitest';
import type { Category, Transaction } from '../../src/db/schema';
import {
  buildExpense,
  effectiveKind,
  monthOf,
  monthSummary,
  pickableCategories,
  todayIso,
  validateExpense,
  type ExpenseFormValues,
} from '../../src/lib/transactions';

const form = (over: Partial<ExpenseFormValues> = {}): ExpenseFormValues => ({
  amount: '456',
  date: '2027-01-05',
  categoryId: 'cat-groc',
  description: 'Vegetables',
  notes: '',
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
    ...buildExpense(form(), 100, { id: crypto.randomUUID(), deviceName: 'Phone' }),
    hlc: 'h',
    deleted: false,
    updatedBy: 'Phone',
    ...over,
  };
}

describe('validateExpense (US-201 AC2)', () => {
  it('requires an amount', () => {
    expect(validateExpense(form({ amount: '  ' }))).toEqual({
      ok: false,
      errors: { amount: 'Enter an amount' },
    });
  });

  it.each(['0', '0.00', '-5'])('rejects %s: the amount must be above ₹0', (amount) => {
    expect(validateExpense(form({ amount }))).toEqual({
      ok: false,
      errors: { amount: 'Enter an amount above ₹0' },
    });
  });

  it.each(['abc', '12.345', '1e3'])('rejects %s as not a rupee amount', (amount) => {
    const result = validateExpense(form({ amount }));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.amount).toMatch(/like 456/);
  });

  it.each([
    ['456', 45600],
    ['1,250.50', 125050],
    ['₹0.01', 1],
    [' 99.9 ', 9990],
  ])('accepts %s as %i paise', (amount, paise) => {
    expect(validateExpense(form({ amount }))).toEqual({ ok: true, amountPaise: paise });
  });

  it('notes, description and category are optional', () => {
    expect(validateExpense(form({ notes: '', description: '', categoryId: '' })).ok).toBe(true);
  });

  it('requires a date', () => {
    expect(validateExpense(form({ date: '' }))).toEqual({
      ok: false,
      errors: { date: 'Pick a date' },
    });
  });
});

describe('buildExpense', () => {
  it('builds a manual debit with trimmed text and no category when none is picked', () => {
    const row = buildExpense(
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
