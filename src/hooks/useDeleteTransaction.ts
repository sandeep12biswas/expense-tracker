import { useCallback, useMemo } from 'react';
import { useToast } from '../components/ui/toastContext';
import { createRepo } from '../db/repo';
import type { ExpenseDB } from '../db/schema';
import { deleteTransaction, restoreTransaction } from '../lib/transactions';

export const UNDO_WINDOW_MS = 5000;

/**
 * Deletes a transaction and offers Undo in a toast for 5 seconds (US-204 AC1). Resolves once
 * the tombstone is stored and queued.
 */
export function useDeleteTransaction(database: ExpenseDB): (id: string) => Promise<void> {
  const toast = useToast();
  const repo = useMemo(() => createRepo(database), [database]);
  return useCallback(
    async (id: string) => {
      await deleteTransaction(repo, id);
      toast({
        message: 'Transaction deleted',
        duration: UNDO_WINDOW_MS,
        action: {
          label: 'Undo',
          onClick: () => {
            void (async () => {
              // Re-read: restore whatever the row holds now, edits that synced in included.
              const latest = await database.transactions.get(id);
              if (!latest) return;
              await restoreTransaction(repo, latest);
              toast({ message: 'Transaction restored' });
            })();
          },
        },
      });
    },
    [database, repo, toast],
  );
}
