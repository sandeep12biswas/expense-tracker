import { useMemo, useState, type FormEvent } from 'react';
import { getSyncState } from '../../db/device';
import { createRepo } from '../../db/repo';
import type { ExpenseDB, Transaction } from '../../db/schema';
import { useAllCategories } from '../../hooks/useCategories';
import { MONTH_ABBREVIATIONS } from '../../lib/dates';
import {
  applyEdit,
  buildTransaction,
  pickableCategories,
  todayIso,
  valuesFromTransaction,
  validateTransaction,
  type TransactionFormErrors,
  type TransactionFormValues,
  type TransactionKind,
} from '../../lib/transactions';
import { Button } from '../ui/Button';
import { Field, SelectField } from '../ui/Field';
import { SegmentedControl } from '../ui/SegmentedControl';

export const FORM_ID = 'transaction-form';

/** The seeded "Income (credits)" category, picked when switching to Income (03-design §9). */
export const INCOME_CATEGORY_ID = 'seed-cat-income';

const KINDS = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
] as const;

/** `'2027-01-05'` → `'Jan 2027'`. */
function monthLabel(iso: string): string {
  const month = MONTH_ABBREVIATIONS[Number(iso.slice(5, 7)) - 1];
  return month ? `${month} ${iso.slice(0, 4)}` : 'this month';
}

export interface TransactionFormProps {
  database: ExpenseDB;
  /** The row to edit (US-203); omitted when adding. */
  transaction?: Transaction;
  /** Called after the row is stored and queued for sync. */
  onSaved: (id: string, kind: TransactionKind) => void;
  /** Today's date; injected by tests. */
  today?: string;
}

/**
 * Add an expense (US-201, FR-11) or income / credit (US-202, FR-12): amount, date, category,
 * description and notes; income can count towards the month's income. Saves through the repo, so
 * the row is stored and queued for sync in one IndexedDB transaction.
 */
export function TransactionForm({
  database,
  transaction,
  onSaved,
  today = todayIso(),
}: TransactionFormProps) {
  const allCategories = useAllCategories(database);
  const repo = useMemo(() => createRepo(database), [database]);
  const [values, setValues] = useState<TransactionFormValues>(() =>
    transaction
      ? valuesFromTransaction(transaction)
      : {
          kind: 'expense',
          amount: '',
          date: today,
          categoryId: '',
          description: '',
          notes: '',
          countAsIncome: true,
        },
  );
  const [errors, setErrors] = useState<TransactionFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const set =
    (field: 'amount' | 'date' | 'categoryId' | 'description' | 'notes') =>
    (event: { target: { value: string } }): void => {
      setValues((v) => ({ ...v, [field]: event.target.value }));
      if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    };

  function setKind(kind: TransactionKind) {
    setValues((v) => {
      // Income starts in the Income category; switching back clears it again.
      let categoryId = v.categoryId;
      if (kind === 'income' && categoryId === '') categoryId = INCOME_CATEGORY_ID;
      if (kind === 'expense' && categoryId === INCOME_CATEGORY_ID) categoryId = '';
      return { ...v, kind, categoryId };
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const result = validateTransaction(values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      let row;
      if (transaction) {
        // Re-read so a change that synced in while the sheet was open is not lost.
        const latest = (await database.transactions.get(transaction.id)) ?? transaction;
        row = applyEdit(latest, values, result.amountPaise);
      } else {
        const { deviceName } = await getSyncState(database);
        row = buildTransaction(values, result.amountPaise, { id: crypto.randomUUID(), deviceName });
      }
      const saved = await repo.put('transactions', row);
      onSaved(saved.id, values.kind);
    } catch {
      setSaveError('Could not save. Please try again.');
      setSaving(false);
    }
  }

  // Active categories, plus the row's own category if it has since been archived.
  const categories = pickableCategories(allCategories);
  const current = allCategories.find((c) => c.id === values.categoryId);
  if (current && !categories.includes(current)) categories.push(current);
  const options = [
    { value: '', label: 'Uncategorized' },
    ...categories.map((c) => ({ value: c.id, label: `${c.icon} ${c.name}` })),
  ];

  return (
    <form id={FORM_ID} noValidate className="grid gap-4" onSubmit={(e) => void submit(e)}>
      <SegmentedControl label="Type" options={KINDS} value={values.kind} onChange={setKind} />
      <Field
        label="Amount (₹)"
        name="amount"
        inputMode="decimal"
        autoComplete="off"
        placeholder="0.00"
        data-autofocus
        className="h-14 font-display text-[28px] font-semibold"
        value={values.amount}
        onChange={set('amount')}
        error={errors.amount}
      />
      <Field
        label="Date"
        name="date"
        type="date"
        value={values.date}
        onChange={set('date')}
        error={errors.date}
      />
      <SelectField
        label="Category"
        name="categoryId"
        options={options}
        value={values.categoryId}
        onChange={set('categoryId')}
      />
      <Field
        label="Description"
        name="description"
        autoComplete="off"
        placeholder="e.g. Vegetables at the market"
        value={values.description}
        onChange={set('description')}
      />
      <Field
        label="Notes (optional)"
        name="notes"
        autoComplete="off"
        value={values.notes}
        onChange={set('notes')}
      />
      {values.kind === 'income' && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            name="countAsIncome"
            className="size-5 accent-accent"
            checked={values.countAsIncome}
            onChange={(e) => setValues((v) => ({ ...v, countAsIncome: e.target.checked }))}
          />
          Count towards {monthLabel(values.date)} income
        </label>
      )}
      {saveError && (
        <p role="alert" className="m-0 text-sm text-negative">
          {saveError}
        </p>
      )}
      <input type="submit" hidden disabled={saving} />
    </form>
  );
}

/** Footer buttons for the sheet that holds the form. */
export function TransactionFormFooter({ onCancel }: { onCancel: () => void }) {
  return (
    <div className="grid grid-cols-[1fr_1.6fr] gap-3">
      <Button variant="secondary" fullWidth onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" form={FORM_ID} fullWidth>
        Save
      </Button>
    </div>
  );
}
