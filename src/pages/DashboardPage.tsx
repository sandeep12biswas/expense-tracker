import { useLiveQuery } from 'dexie-react-hooks';
import type { ExpenseDB } from '../db/schema';
import { NeedWantBadge } from '../components/ui/NeedWantBadge';
import { useMonthTransactions } from '../hooks/useMonthTransactions';
import { formatRupees } from '../lib/money';
import { monthIncome, monthOf, monthSummary, todayIso } from '../lib/transactions';

export interface DashboardPageProps {
  database: ExpenseDB;
  month?: string;
}

/**
 * Interim dashboard: this month's spending and its Need/Want split, updated live. The full
 * dashboard (summary cards, donut, category table) arrives with US-501 to US-503.
 */
export function DashboardPage({ database, month = monthOf(todayIso()) }: DashboardPageProps) {
  const transactions = useMonthTransactions(database, month);
  const categories = useLiveQuery(() => database.categories.toArray(), [database]);
  // `null` once loaded with no income set for the month (US-401 sets it).
  const setIncome = useLiveQuery(
    async () => (await database.monthlyIncome.get(month)) ?? null,
    [database, month],
  );
  if (!transactions || !categories || setIncome === undefined) return null;
  const summary = monthSummary(transactions, categories);
  const income = monthIncome(transactions, setIncome ?? undefined);
  return (
    <section
      aria-label="This month"
      className="grid gap-4 rounded-card border border-border bg-surface p-5"
    >
      <div className="grid grid-cols-2 gap-3">
        <div>
          <p className="m-0 text-xs font-semibold text-ink-3">Spent this month</p>
          <p
            data-testid="spent"
            className="m-0 font-display text-[28px] font-semibold tabular-nums"
          >
            {formatRupees(summary.spentPaise)}
          </p>
        </div>
        <div>
          <p className="m-0 text-xs font-semibold text-ink-3">Income this month</p>
          <p
            data-testid="income"
            className="m-0 font-display text-[28px] font-semibold text-positive tabular-nums"
          >
            {formatRupees(income)}
          </p>
        </div>
      </div>
      <dl className="m-0 grid grid-cols-2 gap-3">
        <div>
          <dt>
            <NeedWantBadge kind="need" />
          </dt>
          <dd data-testid="need" className="m-0 mt-1 font-semibold tabular-nums">
            {formatRupees(summary.needPaise)}
          </dd>
        </div>
        <div>
          <dt>
            <NeedWantBadge kind="want" />
          </dt>
          <dd data-testid="want" className="m-0 mt-1 font-semibold tabular-nums">
            {formatRupees(summary.wantPaise)}
          </dd>
        </div>
      </dl>
      <p className="m-0 text-xs text-ink-3">The full dashboard arrives with US-501.</p>
    </section>
  );
}
