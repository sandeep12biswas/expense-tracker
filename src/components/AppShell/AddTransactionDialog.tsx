import { Button } from '../ui/Button';
import { Sheet } from '../ui/Sheet';

/**
 * Placeholder for Add transaction: the shell wires the FAB, sidebar button and `N` shortcut
 * to it; the real form arrives with US-201.
 */
export function AddTransactionDialog({ onClose }: { onClose: () => void }) {
  return (
    <Sheet
      open
      title="Add transaction"
      onClose={onClose}
      footer={
        <Button variant="secondary" fullWidth onClick={onClose}>
          Close
        </Button>
      }
    >
      <p className="m-0 text-sm text-ink-2">The transaction form is coming soon.</p>
    </Sheet>
  );
}
