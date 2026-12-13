import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../src/components/ui/Toast';
import { getSyncState } from '../../src/db/device';
import { createRepo } from '../../src/db/repo';
import type { ExpenseDB } from '../../src/db/schema';
import { seedDefaults } from '../../src/db/seed';
import { UNDO_WINDOW_MS, useDeleteTransaction } from '../../src/hooks/useDeleteTransaction';
import { ToastContext, type ToastOptions } from '../../src/components/ui/toastContext';
import {
  buildTransaction,
  deleteTransaction,
  restoreTransaction,
} from '../../src/lib/transactions';
import { DashboardPage } from '../../src/pages/DashboardPage';
import { TransactionsPage } from '../../src/pages/TransactionsPage';
import { freshDbName, openDb } from './dbHelpers';

let db: ExpenseDB;

async function addMilk() {
  return createRepo(db).put(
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
      { id: 'milk', deviceName: 'Phone' },
    ),
  );
}

beforeEach(async () => {
  db = openDb(freshDbName());
  await seedDefaults(db);
  await getSyncState(db);
  await addMilk();
  await db.outbox.clear(); // as if already uploaded
});

afterEach(() => {
  vi.useRealTimers();
  db.close();
});

describe('deleteTransaction / restoreTransaction', () => {
  it('writes a tombstone, then a newer active row; both are queued for sync', async () => {
    const repo = createRepo(db);
    const before = (await db.transactions.get('milk'))!;
    const tomb = await deleteTransaction(repo, 'milk');
    expect(tomb).toMatchObject({ id: 'milk', deleted: true, description: 'Milk' });
    expect(tomb.hlc > before.hlc).toBe(true);
    const restored = await restoreTransaction(repo, tomb);
    expect(restored).toMatchObject({ id: 'milk', deleted: false, amountPaise: 4500 });
    expect(restored.hlc > tomb.hlc).toBe(true);
    const outbox = await db.outbox.toArray();
    expect(outbox.map((e) => e.row.deleted)).toEqual([true, false]);
  });
});

function renderPages() {
  render(
    <ToastProvider>
      <DashboardPage database={db} month="2027-01" />
      <TransactionsPage database={db} month="2027-01" />
    </ToastProvider>,
  );
}

async function deleteMilk(user: Pick<typeof userEvent, 'click'> = userEvent) {
  await user.click(await screen.findByRole('button', { name: /^Edit Milk/ }));
  const sheet = screen.getByRole('dialog', { name: 'Edit transaction' });
  await user.click(within(sheet).getByRole('button', { name: 'Delete' }));
}

describe('Delete with undo (US-204)', () => {
  it('Delete in the edit sheet removes the row at once, updates the dashboard and queues the deletion', async () => {
    renderPages();
    expect(await screen.findByTestId('spent')).toHaveTextContent('₹45.00');
    await deleteMilk();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('No transactions this month')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('spent')).toHaveTextContent('₹0.00'));
    // A tombstone, not a physical delete (03-design §2.1), queued for every device.
    expect(await db.transactions.get('milk')).toMatchObject({ deleted: true });
    const outbox = await db.outbox.toArray();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ rowId: 'milk', row: { deleted: true } });
  });

  it('AC1: an Undo option appears; Undo brings the row back and queues the restore', async () => {
    renderPages();
    await deleteMilk();
    const toast = await screen.findByTestId('toast');
    expect(toast).toHaveTextContent('Transaction deleted');
    await userEvent.click(within(toast).getByRole('button', { name: 'Undo' }));

    expect(await screen.findByText('Transaction restored')).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'Expenses' });
    expect(list).toHaveTextContent('Milk');
    await waitFor(() => expect(screen.getByTestId('spent')).toHaveTextContent('₹45.00'));
    expect(await db.transactions.get('milk')).toMatchObject({ deleted: false });
    const outbox = await db.outbox.toArray();
    expect(outbox.map((e) => e.row.deleted)).toEqual([true, false]);
  });

  it('AC1: the toast offers Undo for exactly 5 seconds', async () => {
    // The toast host's timing is covered in ui/Toast.test.tsx; here, what delete asks for.
    const shown: ToastOptions[] = [];
    function Probe() {
      const remove = useDeleteTransaction(db);
      return (
        <button type="button" onClick={() => void remove('milk')}>
          delete
        </button>
      );
    }
    render(
      <ToastContext.Provider value={(t) => shown.push(t)}>
        <Probe />
      </ToastContext.Provider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'delete' }));
    await waitFor(() => expect(shown).toHaveLength(1));
    expect(UNDO_WINDOW_MS).toBe(5000);
    expect(shown[0]).toMatchObject({
      message: 'Transaction deleted',
      duration: 5000,
      action: { label: 'Undo' },
    });
    expect(await db.transactions.get('milk')).toMatchObject({ deleted: true });
  });

  it('a failed delete keeps the sheet open and says so', async () => {
    renderPages();
    vi.spyOn(db, 'transaction').mockRejectedValueOnce(new Error('quota'));
    await deleteMilk();
    expect(await screen.findByText('Could not delete. Please try again.')).toBeInTheDocument();
    const sheet = screen.getByRole('dialog', { name: 'Edit transaction' });
    expect(within(sheet).getByRole('button', { name: 'Delete' })).toBeEnabled();
    expect(await db.transactions.get('milk')).toMatchObject({ deleted: false });
    vi.restoreAllMocks();
  });
});
