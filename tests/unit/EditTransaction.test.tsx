import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ToastProvider } from '../../src/components/ui/Toast';
import { getSyncState } from '../../src/db/device';
import { createRepo } from '../../src/db/repo';
import type { ExpenseDB, Transaction } from '../../src/db/schema';
import { seedDefaults } from '../../src/db/seed';
import { buildTransaction } from '../../src/lib/transactions';
import { DashboardPage } from '../../src/pages/DashboardPage';
import { TransactionsPage } from '../../src/pages/TransactionsPage';
import { freshDbName, openDb } from './dbHelpers';

let db: ExpenseDB;
let milk: Transaction;

beforeEach(async () => {
  db = openDb(freshDbName());
  await seedDefaults(db);
  await getSyncState(db);
  milk = await createRepo(db).put(
    'transactions',
    buildTransaction(
      {
        kind: 'expense',
        amount: '',
        date: '2027-01-05',
        categoryId: 'seed-cat-groceries',
        description: 'Milk',
        notes: '',
        countAsIncome: false,
      },
      4500,
      { id: 'milk', deviceName: "Asha's Phone" },
    ),
  );
  await db.outbox.clear(); // as if already uploaded
});

afterEach(() => db.close());

function renderPages() {
  render(
    <ToastProvider>
      <DashboardPage database={db} month="2027-01" />
      <TransactionsPage database={db} month="2027-01" />
    </ToastProvider>,
  );
}

async function openEdit() {
  await userEvent.click(await screen.findByRole('button', { name: /^Edit Milk/ }));
  return screen.getByRole('dialog', { name: 'Edit transaction' });
}

describe('Edit a transaction (US-203)', () => {
  it('tapping a row opens the sheet filled with its values and who added it', async () => {
    renderPages();
    const sheet = await openEdit();
    expect(within(sheet).getByLabelText('Amount (₹)')).toHaveValue('45');
    expect(within(sheet).getByLabelText('Date')).toHaveValue('2027-01-05');
    expect(within(sheet).getByLabelText('Description')).toHaveValue('Milk');
    await waitFor(() =>
      expect(within(sheet).getByLabelText('Category')).toHaveValue('seed-cat-groceries'),
    );
    expect(within(sheet).getByRole('button', { name: 'Expense' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(sheet).toHaveTextContent("Added by Asha's Phone");
  });

  it('AC1/AC2: saving stores the change, queues it for sync, and the list and dashboard update at once', async () => {
    renderPages();
    expect(await screen.findByTestId('spent')).toHaveTextContent('₹45.00');
    const sheet = await openEdit();
    const amount = within(sheet).getByLabelText('Amount (₹)');
    await userEvent.clear(amount);
    await userEvent.type(amount, '60.50');
    await userEvent.clear(within(sheet).getByLabelText('Description'));
    await userEvent.type(within(sheet).getByLabelText('Description'), 'Milk and curd');
    await userEvent.type(within(sheet).getByLabelText('Notes (optional)'), 'Amul');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Changes saved')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Stored locally, same row, new HLC.
    const rows = await db.transactions.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: 'milk',
      amountPaise: 6050,
      description: 'Milk and curd',
      notes: 'Amul',
      createdBy: "Asha's Phone",
      source: 'manual',
    });
    expect(rows[0]!.hlc > milk.hlc).toBe(true);
    // Queued in the outbox for sync.
    const outbox = await db.outbox.toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ table: 'transactions', rowId: 'milk', hlc: rows[0]!.hlc });

    // AC2: the dashboard and the list reflect it at once.
    await waitFor(() => expect(screen.getByTestId('spent')).toHaveTextContent('₹60.50'));
    expect(screen.getByRole('list', { name: 'Expenses' })).toHaveTextContent('Milk and curd');
  });

  it('switching an expense to income moves it to the credits list and off spending', async () => {
    renderPages();
    const sheet = await openEdit();
    await userEvent.click(within(sheet).getByRole('button', { name: 'Income' }));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.getByTestId('spent')).toHaveTextContent('₹0.00'));
    expect(screen.getByTestId('income')).toHaveTextContent('₹45.00');
    expect(await screen.findByRole('list', { name: 'Income & credits' })).toHaveTextContent('Milk');
    expect(screen.queryByRole('list', { name: 'Expenses' })).not.toBeInTheDocument();
  });

  it('validation applies: clearing the amount blocks the save', async () => {
    renderPages();
    const sheet = await openEdit();
    await userEvent.clear(within(sheet).getByLabelText('Amount (₹)'));
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(await within(sheet).findByText('Enter an amount')).toBeInTheDocument();
    expect(await db.outbox.count()).toBe(0);
    expect((await db.transactions.get('milk'))!.amountPaise).toBe(4500);
  });

  it('Cancel closes without writing anything', async () => {
    renderPages();
    const sheet = await openEdit();
    await userEvent.type(within(sheet).getByLabelText('Description'), ' changed');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await db.outbox.count()).toBe(0);
    expect((await db.transactions.get('milk'))!.description).toBe('Milk');
  });

  it('a row in an archived category keeps its name and its category in the picker', async () => {
    await db.categories.update('seed-cat-groceries', { archived: true });
    renderPages();
    const list = await screen.findByRole('list', { name: 'Expenses' });
    await waitFor(() => expect(list).toHaveTextContent('Groceries'));
    const sheet = await openEdit();
    await waitFor(() =>
      expect(within(sheet).getByLabelText('Category')).toHaveValue('seed-cat-groceries'),
    );
  });

  it('keeps a change that synced in while the sheet was open', async () => {
    renderPages();
    const sheet = await openEdit();
    // Another device set the Need/Want override meanwhile (applied by sync).
    await db.transactions.update('milk', { needWantOverride: 'want' });
    await userEvent.type(within(sheet).getByLabelText('Notes (optional)'), 'x');
    await userEvent.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(async () =>
      expect(await db.transactions.get('milk')).toMatchObject({
        notes: 'x',
        needWantOverride: 'want',
      }),
    );
  });
});
