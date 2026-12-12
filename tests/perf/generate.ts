import type { Category, Transaction } from '../../src/db/schema';

/** Small, fast, seeded PRNG so every run generates the same data. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CATEGORY_SEEDS: [string, Category['kind'], boolean][] = [
  ['Groceries', 'need', false],
  ['Rent', 'need', false],
  ['Utilities', 'need', false],
  ['Fuel', 'need', false],
  ['Medical', 'need', false],
  ['Education', 'need', false],
  ['Insurance', 'need', false],
  ['EMI / Loan', 'need', false],
  ['Household help', 'need', false],
  ['Dining out', 'want', false],
  ['Shopping', 'want', false],
  ['Entertainment', 'want', false],
  ['Travel', 'want', false],
  ['Subscriptions', 'want', false],
  ['Gifts', 'want', false],
  ['Personal care', 'want', false],
  ['Salary', 'need', true],
  ['Transfer', 'need', true],
  ['Credit Card Payment', 'need', true],
];

export function generateCategories(): Category[] {
  return CATEGORY_SEEDS.map(([name, kind, excludeFromSpend], i) => ({
    id: `cat-${i}`,
    name,
    icon: '•',
    kind,
    monthlyBudgetPaise: excludeFromSpend ? 0 : 500_000 * (i + 1),
    excludeFromSpend,
    sortOrder: i,
    archived: false,
    hlc: `0001765012345678-0000-00000000`,
    deleted: false,
    updatedBy: 'perf',
  }));
}

export interface GenerateOptions {
  count: number;
  /** The newest month, `YYYY-MM`; data is spread over `months` months ending here. */
  endMonth: string;
  months?: number;
  seed?: number;
}

/**
 * Realistic household history: ~90% debits, ~5% deleted, 1–31 day spread, amounts from ₹10 to
 * ₹50,000 in integer paise. With 20,000 rows over 36 months, a month holds ~550 transactions.
 */
export function generateTransactions({
  count,
  endMonth,
  months = 36,
  seed = 2027,
}: GenerateOptions): Transaction[] {
  const random = mulberry32(seed);
  const [endYear, endMon] = endMonth.split('-').map(Number) as [number, number];
  const categories = generateCategories();
  const rows: Transaction[] = [];
  for (let i = 0; i < count; i += 1) {
    const back = Math.floor(random() * months);
    const monthIndex = endYear * 12 + (endMon - 1) - back;
    const year = Math.floor(monthIndex / 12);
    const month = (monthIndex % 12) + 1;
    const day = 1 + Math.floor(random() * 28);
    const credit = random() < 0.1;
    const category = categories[Math.floor(random() * categories.length)]!;
    rows.push({
      id: `txn-${seed}-${i}`,
      date: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
      description: `${category.name.toUpperCase()} UPI/${100000 + i}`,
      amountPaise: 1000 + Math.floor(random() * 4_999_000),
      direction: credit ? 'credit' : 'debit',
      categoryId: random() < 0.05 ? null : category.id,
      needWantOverride: random() < 0.05 ? 'want' : null,
      notes: '',
      source: random() < 0.7 ? 'csv' : 'manual',
      importBatchId: null,
      account: 'HDFC Savings',
      dedupeHash: `h${i}`,
      createdBy: 'perf',
      countAsIncome: credit && random() < 0.5,
      recurringId: null,
      recurringPeriod: null,
      hlc: `0001765012345678-0000-00000000`,
      deleted: random() < 0.05,
      updatedBy: 'perf',
    });
  }
  return rows;
}
