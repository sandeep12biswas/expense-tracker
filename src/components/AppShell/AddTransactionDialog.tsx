import { useEffect, useRef } from 'react';

/**
 * Placeholder for Add transaction: the shell wires the FAB, sidebar button and `N` shortcut
 * to it now; the real form (and the Sheet it lives in) arrives with US-201 / US-010.
 */
export function AddTransactionDialog({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-backdrop md:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-transaction-title"
        className="w-full rounded-t-sheet bg-surface p-6 shadow-sheet md:w-[520px] md:rounded-card"
      >
        <h2 id="add-transaction-title" className="m-0 mb-2 text-[15px] font-semibold">
          Add transaction
        </h2>
        <p className="m-0 mb-4 text-sm text-ink-2">The transaction form is coming soon.</p>
        <button ref={closeRef} type="button" className="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
