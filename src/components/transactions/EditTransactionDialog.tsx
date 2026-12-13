import type { ExpenseDB, Transaction } from '../../db/schema';
import { useToast } from '../ui/toastContext';
import { Sheet } from '../ui/Sheet';
import { TransactionForm, TransactionFormFooter } from './TransactionForm';

export interface EditTransactionDialogProps {
  database: ExpenseDB;
  transaction: Transaction;
  onClose: () => void;
}

/** Edit any field of a transaction (US-203, FR-13), in the same sheet as Add. */
export function EditTransactionDialog({
  database,
  transaction,
  onClose,
}: EditTransactionDialogProps) {
  const toast = useToast();
  return (
    <Sheet
      open
      title="Edit transaction"
      onClose={onClose}
      footer={<TransactionFormFooter onCancel={onClose} />}
    >
      <TransactionForm
        database={database}
        transaction={transaction}
        onSaved={() => {
          toast({ message: 'Changes saved' });
          onClose();
        }}
      />
      <p className="m-0 mt-4 text-xs text-ink-3">Added by {transaction.createdBy}</p>
    </Sheet>
  );
}
