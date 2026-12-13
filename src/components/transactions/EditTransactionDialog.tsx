import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { ExpenseDB, Transaction } from '../../db/schema';
import { useDeleteTransaction } from '../../hooks/useDeleteTransaction';
import { Button } from '../ui/Button';
import { useToast } from '../ui/toastContext';
import { Sheet } from '../ui/Sheet';
import { TransactionForm, TransactionFormFooter } from './TransactionForm';

export interface EditTransactionDialogProps {
  database: ExpenseDB;
  transaction: Transaction;
  onClose: () => void;
}

/**
 * Edit any field of a transaction (US-203, FR-13), in the same sheet as Add. Delete (US-204)
 * closes the sheet and offers Undo for 5 seconds.
 */
export function EditTransactionDialog({
  database,
  transaction,
  onClose,
}: EditTransactionDialogProps) {
  const toast = useToast();
  const remove = useDeleteTransaction(database);
  const [deleting, setDeleting] = useState(false);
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
      <div className="mt-4 flex items-center justify-between gap-3">
        <p className="m-0 text-xs text-ink-3">Added by {transaction.createdBy}</p>
        <Button
          variant="destructive"
          icon={<Trash2 aria-hidden="true" size={16} />}
          disabled={deleting}
          onClick={() => {
            setDeleting(true);
            void remove(transaction.id).then(onClose, () => {
              setDeleting(false);
              toast({ message: 'Could not delete. Please try again.' });
            });
          }}
        >
          Delete
        </Button>
      </div>
    </Sheet>
  );
}
