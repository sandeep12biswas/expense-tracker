import { useMemo, useState, type FormEvent } from 'react';
import { getSyncState } from '../../db/device';
import { createRepo } from '../../db/repo';
import type { ExpenseDB } from '../../db/schema';
import { useCategories } from '../../hooks/useCategories';
import {
  buildExpense,
  todayIso,
  validateExpense,
  type ExpenseFormErrors,
  type ExpenseFormValues,
} from '../../lib/transactions';
import { Button } from '../ui/Button';
import { Field, SelectField } from '../ui/Field';

export const FORM_ID = 'transaction-form';

export interface TransactionFormProps {
  database: ExpenseDB;
  /** Called with the saved row's id after it is stored and queued for sync. */
  onSaved: (id: string) => void;
  /** Today's date; injected by tests. */
  today?: string;
}

/**
 * Add an expense (US-201, FR-11): amount, date, category, description and notes. Saves through
 * the repo, so the row is stored and queued for sync in one IndexedDB transaction.
 */
export function TransactionForm({ database, onSaved, today = todayIso() }: TransactionFormProps) {
  const categories = useCategories(database);
  const repo = useMemo(() => createRepo(database), [database]);
  const [values, setValues] = useState<ExpenseFormValues>({
    amount: '',
    date: today,
    categoryId: '',
    description: '',
    notes: '',
  });
  const [errors, setErrors] = useState<ExpenseFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const set =
    (field: keyof ExpenseFormValues) =>
    (event: { target: { value: string } }): void => {
      setValues((v) => ({ ...v, [field]: event.target.value }));
      if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    };

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const result = validateExpense(values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const { deviceName } = await getSyncState(database);
      const saved = await repo.put(
        'transactions',
        buildExpense(values, result.amountPaise, { id: crypto.randomUUID(), deviceName }),
      );
      onSaved(saved.id);
    } catch {
      setSaveError('Could not save. Please try again.');
      setSaving(false);
    }
  }

  const options = [
    { value: '', label: 'Uncategorized' },
    ...categories.map((c) => ({ value: c.id, label: `${c.icon} ${c.name}` })),
  ];

  return (
    <form id={FORM_ID} noValidate className="grid gap-4" onSubmit={(e) => void submit(e)}>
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
