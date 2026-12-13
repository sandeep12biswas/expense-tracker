import { ReceiptText } from 'lucide-react';
import { useMemo } from 'react';
import type { ExpenseDB } from '../db/schema';
import { TxnRow } from '../components/transactions/TxnRow';
import { EmptyState } from '../components/ui/EmptyState';
import { useCategories } from '../hooks/useCategories';
import { useMonthTransactions } from '../hooks/useMonthTransactions';
import { monthOf, todayIso } from '../lib/transactions';

export interface TransactionsPageProps {
  database: ExpenseDB;
  /** `YYYY-MM`; the current month by default. Search and filters arrive with US-207. */
  month?: string;
}

/** This month's transactions, newest first, updated live as they are saved (US-201). */
export function TransactionsPage({ database, month = monthOf(todayIso()) }: TransactionsPageProps) {
  const transactions = useMonthTransactions(database, month);
  const categories = useCategories(database);
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  if (transactions === undefined) return null;
  if (transactions.length === 0) {
    return (
      <EmptyState icon={ReceiptText} title="No transactions this month">
        Tap Add to record an expense.
      </EmptyState>
    );
  }
  return (
    <section className="rounded-card border border-border bg-surface px-4 py-1">
      <ul aria-label="Transactions" className="m-0 list-none p-0">
        {transactions.map((t) => (
          <TxnRow key={t.id} txn={t} categories={byId} />
        ))}
      </ul>
    </section>
  );
}
