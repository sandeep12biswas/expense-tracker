import { ReceiptText } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Category, ExpenseDB, Transaction } from '../db/schema';
import { EditTransactionDialog } from '../components/transactions/EditTransactionDialog';
import { TxnRow } from '../components/transactions/TxnRow';
import { EmptyState } from '../components/ui/EmptyState';
import { useAllCategories } from '../hooks/useCategories';
import { useMonthTransactions } from '../hooks/useMonthTransactions';
import { monthOf, todayIso } from '../lib/transactions';

export interface TransactionsPageProps {
  database: ExpenseDB;
  /** `YYYY-MM`; the current month by default. Search and filters arrive with US-207. */
  month?: string;
}

function TxnSection({
  title,
  rows,
  categories,
  onEdit,
}: {
  title: string;
  rows: Transaction[];
  categories: ReadonlyMap<string, Category>;
  onEdit: (txn: Transaction) => void;
}) {
  if (rows.length === 0) return null;
  return (
    <section aria-label={title} className="grid gap-2">
      <h2 className="m-0 text-xs font-semibold tracking-[0.06em] text-ink-3 uppercase">{title}</h2>
      <div className="rounded-card border border-border bg-surface px-4 py-1">
        <ul aria-label={title} className="m-0 list-none p-0">
          {rows.map((t) => (
            <TxnRow key={t.id} txn={t} categories={categories} onEdit={onEdit} />
          ))}
        </ul>
      </div>
    </section>
  );
}

/**
 * This month's transactions, newest first, updated live as they are saved (US-201). Expenses
 * and income / credits are listed separately (US-202 AC1).
 */
export function TransactionsPage({ database, month = monthOf(todayIso()) }: TransactionsPageProps) {
  const transactions = useMonthTransactions(database, month);
  // All categories, archived too, so old rows keep their names.
  const categories = useAllCategories(database);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const byId = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  if (transactions === undefined) return null;
  if (transactions.length === 0) {
    return (
      <EmptyState icon={ReceiptText} title="No transactions this month">
        Tap Add to record an expense or income.
      </EmptyState>
    );
  }
  return (
    <div className="grid gap-5">
      <TxnSection
        title="Expenses"
        rows={transactions.filter((t) => t.direction === 'debit')}
        categories={byId}
        onEdit={setEditing}
      />
      <TxnSection
        title="Income & credits"
        rows={transactions.filter((t) => t.direction === 'credit')}
        categories={byId}
        onEdit={setEditing}
      />
      {editing && (
        <EditTransactionDialog
          database={database}
          transaction={editing}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
