import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AddTransactionDialog } from '../../src/components/AppShell/AddTransactionDialog';
import { TransactionForm } from '../../src/components/transactions/TransactionForm';
import { ToastProvider } from '../../src/components/ui/Toast';
import { getSyncState } from '../../src/db/device';
import { createRepo } from '../../src/db/repo';
import type { ExpenseDB } from '../../src/db/schema';
import { seedDefaults } from '../../src/db/seed';
import { buildTransaction, type TransactionFormValues } from '../../src/lib/transactions';
import { DashboardPage } from '../../src/pages/DashboardPage';
import { TransactionsPage } from '../../src/pages/TransactionsPage';
import { freshDbName, openDb } from './dbHelpers';

let db: ExpenseDB;

beforeEach(async () => {
  db = openDb(freshDbName());
  await seedDefaults(db);
  await getSyncState(db);
});

afterEach(() => db.close());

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

const typeGroup = () => screen.getByRole('group', { name: 'Type' });

describe('Expense | Income switch (US-202)', () => {
  it('starts on Expense; Income picks the Income category and shows the count-as-income box', async () => {
    renderForm();
    expect(within(typeGroup()).getByRole('button', { name: 'Expense' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('option', { name: '💰 Income' })).toBeInTheDocument(),
    );

    await userEvent.click(within(typeGroup()).getByRole('button', { name: 'Income' }));
    expect(within(typeGroup()).getByRole('button', { name: 'Income' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByLabelText('Category')).toHaveValue('seed-cat-income');
    expect(screen.getByRole('checkbox', { name: 'Count towards Jan 2027 income' })).toBeChecked();

    // Back to Expense: the Income category is cleared and the box hidden.
    await userEvent.click(within(typeGroup()).getByRole('button', { name: 'Expense' }));
    expect(screen.getByLabelText('Category')).toHaveValue('');
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('keeps a category the user already picked when switching to Income', async () => {
    renderForm();
    await waitFor(() =>
      expect(screen.getByRole('option', { name: '🛒 Groceries' })).toBeInTheDocument(),
    );
    await userEvent.selectOptions(screen.getByLabelText('Category'), 'seed-cat-groceries');
    await userEvent.click(within(typeGroup()).getByRole('button', { name: 'Income' }));
    expect(screen.getByLabelText('Category')).toHaveValue('seed-cat-groceries');
  });

  it('the month in the label follows the date', async () => {
    renderForm();
    await userEvent.click(within(typeGroup()).getByRole('button', { name: 'Income' }));
    await userEvent.clear(screen.getByLabelText('Date'));
    await userEvent.type(screen.getByLabelText('Date'), '2027-03-31');
    expect(screen.getByRole('checkbox', { name: 'Count towards Mar 2027 income' })).toBeChecked();
  });

  it('AC1/AC2: saves a credit, counted as income by default', async () => {
    const onSaved = renderForm();
    await userEvent.click(within(typeGroup()).getByRole('button', { name: 'Income' }));
    await userEvent.type(screen.getByLabelText('Amount (₹)'), '85,000');
    await userEvent.type(screen.getByLabelText('Description'), 'Salary');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(expect.any(String), 'income'));
    const [row] = await db.transactions.toArray();
    expect(row).toMatchObject({
      direction: 'credit',
      amountPaise: 8500000,
      categoryId: 'seed-cat-income',
      countAsIncome: true,
      description: 'Salary',
    });
    expect(await db.outbox.count()).toBe(1);
  });

  it('AC2: unticking the box saves a credit that does not count as income (e.g. a refund)', async () => {
    const onSaved = renderForm();
    await userEvent.click(within(typeGroup()).getByRole('button', { name: 'Income' }));
    await userEvent.type(screen.getByLabelText('Amount (₹)'), '499');
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect((await db.transactions.toArray())[0]).toMatchObject({
      direction: 'credit',
      countAsIncome: false,
    });
  });

  it('the amount rules apply to income too', async () => {
    const onSaved = renderForm();
    await userEvent.click(within(typeGroup()).getByRole('button', { name: 'Income' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Enter an amount')).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('the dialog confirms with "Income saved"', async () => {
    render(
      <ToastProvider>
        <AddTransactionDialog database={db} onClose={() => {}} />
      </ToastProvider>,
    );
    await userEvent.click(within(typeGroup()).getByRole('button', { name: 'Income' }));
    await userEvent.type(screen.getByLabelText('Amount (₹)'), '100');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Income saved')).toBeInTheDocument();
  });
});

describe('listing and income (US-202)', () => {
  const ctx = (id: string) => ({ id, deviceName: 'P' });
  const values = (over: Partial<TransactionFormValues>): TransactionFormValues => ({
    kind: 'expense',
    amount: '',
    date: '2027-01-05',
    categoryId: '',
    description: '',
    notes: '',
    countAsIncome: true,
    ...over,
  });

  it('AC1: credits are listed apart from expenses, with a + amount', async () => {
    const repo = createRepo(db);
    await repo.put(
      'transactions',
      buildTransaction(values({ description: 'Milk' }), 4500, ctx('e')),
    );
    await repo.put(
      'transactions',
      buildTransaction(
        values({ kind: 'income', description: 'Salary', categoryId: 'seed-cat-income' }),
        8500000,
        ctx('i'),
      ),
    );
    render(<TransactionsPage database={db} month="2027-01" />);
    const expenses = await screen.findByRole('list', { name: 'Expenses' });
    const credits = screen.getByRole('list', { name: 'Income & credits' });
    expect(within(expenses).getAllByRole('listitem')).toHaveLength(1);
    expect(expenses).toHaveTextContent('Milk');
    expect(within(credits).getAllByRole('listitem')).toHaveLength(1);
    expect(credits).toHaveTextContent('Salary');
    expect(credits).toHaveTextContent('+₹85,000.00');
    // No Need/Want badge on a credit.
    expect(within(credits).queryByText(/NEED|WANT/)).not.toBeInTheDocument();
  });

  it('only shows the sections that have rows', async () => {
    await createRepo(db).put(
      'transactions',
      buildTransaction(values({ kind: 'income' }), 100, ctx('i')),
    );
    render(<TransactionsPage database={db} month="2027-01" />);
    expect(await screen.findByRole('list', { name: 'Income & credits' })).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Expenses' })).not.toBeInTheDocument();
  });

  it('AC2: the dashboard counts only credits marked as income, and credits are not spending', async () => {
    render(<DashboardPage database={db} month="2027-01" />);
    expect(await screen.findByTestId('income')).toHaveTextContent('₹0.00');
    const repo = createRepo(db);
    await repo.put(
      'transactions',
      buildTransaction(values({ kind: 'income' }), 8500000, ctx('salary')),
    );
    await repo.put(
      'transactions',
      buildTransaction(values({ kind: 'income', countAsIncome: false }), 49900, ctx('refund')),
    );
    await waitFor(() => expect(screen.getByTestId('income')).toHaveTextContent('₹85,000.00'));
    expect(screen.getByTestId('spent')).toHaveTextContent('₹0.00');

    // An amount set for the month (US-401) takes precedence.
    await repo.put('monthlyIncome', { id: '2027-01', amountPaise: 9000000, notes: '' });
    await waitFor(() => expect(screen.getByTestId('income')).toHaveTextContent('₹90,000.00'));
  });
});
