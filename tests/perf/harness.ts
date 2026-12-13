// Browser-side benchmarks for the performance budget (US-005, NFR-06). Built by
// vite.perf.config.ts and driven by tests/e2e/perf.spec.ts with CPU throttling.
import { transactionsInMonth } from '../../src/db/queries';
import { ExpenseDB, type Category } from '../../src/db/schema';
import { addPaise } from '../../src/lib/money';
import { generateCategories, generateTransactions } from './generate';

export interface BenchmarkResult {
  rows: number;
  monthRows: number;
  seedMs: number;
  runsMs: number[];
  medianMs: number;
  /** Total spent, to prove the work was really done. */
  spentPaise: number;
}

/** The data the dashboard needs for one month (03-design §6), as a stand-in until US-501. */
async function dashboardData(db: ExpenseDB, month: string, categories: Map<string, Category>) {
  const transactions = await transactionsInMonth(db, month);
  let spent = 0;
  let need = 0;
  let want = 0;
  const byCategory = new Map<string, number>();
  for (const t of transactions) {
    const category = t.categoryId ? categories.get(t.categoryId) : undefined;
    if (t.direction !== 'debit' || category?.excludeFromSpend) continue;
    spent = addPaise(spent, t.amountPaise);
    if ((t.needWantOverride ?? category?.kind ?? 'want') === 'need')
      need = addPaise(need, t.amountPaise);
    else want = addPaise(want, t.amountPaise);
    const key = t.categoryId ?? 'uncategorized';
    byCategory.set(key, addPaise(byCategory.get(key) ?? 0, t.amountPaise));
  }
  return { count: transactions.length, spent, need, want, byCategory };
}

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
};

async function benchmarkDashboardData({
  count,
  month = '2027-01',
  runs = 7,
}: {
  count: number;
  month?: string;
  runs?: number;
}): Promise<BenchmarkResult> {
  const db = new ExpenseDB(`perf-${Date.now()}-${Math.random()}`);
  try {
    const categories = generateCategories();
    const rows = generateTransactions({ count, endMonth: month });
    const seedStart = performance.now();
    await db.categories.bulkPut(categories);
    await db.transactions.bulkPut(rows);
    const seedMs = performance.now() - seedStart;

    const categoryMap = new Map(categories.map((c) => [c.id, c]));
    await dashboardData(db, month, categoryMap); // warm-up, not measured
    const runsMs: number[] = [];
    let result = await dashboardData(db, month, categoryMap);
    for (let i = 0; i < runs; i += 1) {
      const start = performance.now();
      result = await dashboardData(db, month, categoryMap);
      runsMs.push(performance.now() - start);
    }
    return {
      rows: count,
      monthRows: result.count,
      seedMs,
      runsMs,
      medianMs: median(runsMs),
      spentPaise: result.spent,
    };
  } finally {
    await db.delete();
  }
}

declare global {
  interface Window {
    perf: { benchmarkDashboardData: typeof benchmarkDashboardData };
  }
}

window.perf = { benchmarkDashboardData };
document.getElementById('status')!.textContent = 'Ready';
