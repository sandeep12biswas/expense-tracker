import type { ExpenseDB } from '../../db/schema';
import { TransactionForm, TransactionFormFooter } from '../transactions/TransactionForm';
import { useToast } from '../ui/toastContext';
import { Sheet } from '../ui/Sheet';

/** Add transaction (US-201), opened by the FAB, the sidebar button and the `N` shortcut. */
export function AddTransactionDialog({
  database,
  onClose,
}: {
  database: ExpenseDB;
  onClose: () => void;
}) {
  const toast = useToast();
  return (
    <Sheet
      open
      title="Add transaction"
      onClose={onClose}
      footer={<TransactionFormFooter onCancel={onClose} />}
    >
      <TransactionForm
        database={database}
        onSaved={(_id, kind) => {
          toast({ message: kind === 'income' ? 'Income saved' : 'Expense saved' });
          onClose();
        }}
      />
    </Sheet>
  );
}
