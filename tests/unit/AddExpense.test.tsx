import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TransactionForm } from '../../src/components/transactions/TransactionForm';
import { AddTransactionDialog } from '../../src/components/AppShell/AddTransactionDialog';
import { ToastProvider } from '../../src/components/ui/Toast';
import { getSyncState } from '../../src/db/device';
import { createRepo } from '../../src/db/repo';
import type { ExpenseDB } from '../../src/db/schema';
import { seedDefaults } from '../../src/db/seed';
import { DashboardPage } from '../../src/pages/DashboardPage';
import { TransactionsPage } from '../../src/pages/TransactionsPage';
import { freshDbName, openDb } from './dbHelpers';

let db: ExpenseDB;

beforeEach(async () => {
  db = openDb(freshDbName());
  await seedDefaults(db);
  await getSyncState(db);
  await db.syncState.update('device', { deviceName: "Asha's Phone" });
});

afterEach(() => {
  db.close();
  vi.restoreAllMocks();
});

function renderForm(onSaved = vi.fn()) {
  render(
    <>
      <TransactionForm database={db} onSaved={onSaved} today="2027-01-05" />
      <button type="submit" form="transaction-form">
        Save
      </button>
    </>,
  );
  return onSaved;
}

describe('TransactionForm (US-201)', () => {
  it('has amount, date, category, description and notes; date defaults to today', async () => {
    renderForm();
    expect(screen.getByLabelText('Amount (₹)')).toHaveAttribute('inputmode', 'decimal');
    expect(screen.getByLabelText('Date')).toHaveValue('2027-01-05');
    expect(screen.getByLabelText('Description')).toBeInTheDocument();
    expect(screen.getByLabelText('Notes (optional)')).toBeInTheDocument();
    const select = screen.getByLabelText('Category');
    await waitFor(() =>
      expect(within(select).getByRole('option', { name: '🛒 Groceries' })).toBeInTheDocument(),
    );
    expect(within(select).getAllByRole('option')[0]).toHaveTextContent('Uncategorized');
  });

  it('AC2: an empty or zero amount shows an error and saves nothing', async () => {
    const onSaved = renderForm();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter an amount')).toBeInTheDocument();
    expect(screen.getByLabelText('Amount (₹)')).toHaveAttribute('aria-invalid', 'true');

    await userEvent.type(screen.getByLabelText('Amount (₹)'), '0');
    expect(screen.queryByText('Enter an amount')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter an amount above ₹0')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
    expect(await db.transactions.count()).toBe(0);
    expect(await db.outbox.count()).toBe(0);
  });

  it('AC1/AC2: a valid expense without notes is stored and queued for sync in one go', async () => {
    const onSaved = renderForm();
    await userEvent.type(screen.getByLabelText('Amount (₹)'), '1,250.50');
    await waitFor(() =>
      expect(screen.getByRole('option', { name: '🛒 Groceries' })).toBeInTheDocument(),
    );
    await userEvent.selectOptions(screen.getByLabelText('Category'), 'seed-cat-groceries');
    await userEvent.type(screen.getByLabelText('Description'), 'Big Bazaar');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    const [row] = await db.transactions.toArray();
    expect(row).toMatchObject({
      id: onSaved.mock.calls[0]![0],
      amountPaise: 125050,
      date: '2027-01-05',
      categoryId: 'seed-cat-groceries',
      description: 'Big Bazaar',
      notes: '',
      direction: 'debit',
      source: 'manual',
      createdBy: "Asha's Phone",
      updatedBy: "Asha's Phone",
      deleted: false,
    });
    const outbox = await db.outbox.toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ table: 'transactions', rowId: row!.id });
  });

  it('Enter in a field submits the form', async () => {
    const onSaved = renderForm();
    await userEvent.type(screen.getByLabelText('Amount (₹)'), '99{Enter}');
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it('shows an error and keeps the form if the save fails', async () => {
    const onSaved = renderForm();
    vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('quota'));
    await userEvent.type(screen.getByLabelText('Amount (₹)'), '10');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save');
    expect(onSaved).not.toHaveBeenCalled();
    expect(await db.outbox.count()).toBe(0);
  });
});

describe('AddTransactionDialog', () => {
  it('saving closes the sheet and shows a toast; Cancel closes without saving', async () => {
    const onClose = vi.fn();
    const { rerender } = render(
      <ToastProvider>
        <AddTransactionDialog database={db} onClose={onClose} />
      </ToastProvider>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Add transaction' });
    expect(within(dialog).getByLabelText('Amount (₹)')).toHaveFocus();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(await db.transactions.count()).toBe(0);

    rerender(
      <ToastProvider>
        <AddTransactionDialog database={db} onClose={onClose} />
      </ToastProvider>,
    );
    await userEvent.type(screen.getByLabelText('Amount (₹)'), '200');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Expense saved')).toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('AC1: saved expenses appear at once', () => {
  const repoFor = () => createRepo(db);
  const month = '2027-01';

  it('the Transactions list updates live, newest first', async () => {
    render(<TransactionsPage database={db} month={month} />);
    expect(await screen.findByText('No transactions this month')).toBeInTheDocument();

    const { buildTransaction } = await import('../../src/lib/transactions');
    const base = {
      kind: 'expense' as const,
      amount: '',
      categoryId: 'seed-cat-groceries',
      notes: '',
      countAsIncome: false,
    };
    await repoFor().put(
      'transactions',
      buildTransaction({ ...base, date: '2027-01-03', description: 'Milk' }, 4500, {
        id: 'a',
        deviceName: 'P',
      }),
    );
    await repoFor().put(
      'transactions',
      buildTransaction({ ...base, date: '2027-01-09', description: '', categoryId: '' }, 12000, {
        id: 'b',
        deviceName: 'P',
      }),
    );
    // Another month and deleted rows stay out.
    await repoFor().put(
      'transactions',
      buildTransaction({ ...base, date: '2027-02-01', description: 'Feb' }, 100, {
        id: 'c',
        deviceName: 'P',
      }),
    );

    const list = await screen.findByRole('list', { name: 'Expenses' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(2));
    const [first, second] = within(list).getAllByRole('listitem');
    expect(first).toHaveTextContent('Uncategorized');
    expect(first).toHaveTextContent('09 Jan');
    expect(first).toHaveTextContent('−₹120.00');
    expect(within(first!).getByText('WANT')).toBeInTheDocument();
    expect(second).toHaveTextContent('Milk');
    expect(second).toHaveTextContent('Groceries');
    expect(second).toHaveTextContent('−₹45.00');
    expect(within(second!).getByText('NEED')).toBeInTheDocument();
  });

  it('the dashboard summary updates live', async () => {
    render(<DashboardPage database={db} month={month} />);
    expect(await screen.findByTestId('spent')).toHaveTextContent('₹0.00');
    const { buildTransaction } = await import('../../src/lib/transactions');
    await repoFor().put(
      'transactions',
      buildTransaction(
        {
          kind: 'expense',
          countAsIncome: false,
          amount: '',
          date: '2027-01-05',
          categoryId: 'seed-cat-groceries',
          description: '',
          notes: '',
        },
        45600,
        { id: 'x', deviceName: 'P' },
      ),
    );
    await waitFor(() => expect(screen.getByTestId('spent')).toHaveTextContent('₹456.00'));
    expect(screen.getByTestId('need')).toHaveTextContent('₹456.00');
    expect(screen.getByTestId('want')).toHaveTextContent('₹0.00');
  });
});
