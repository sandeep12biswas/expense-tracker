import { Plus } from 'lucide-react';

/** Floating "Add transaction" button, mobile only, above the bottom nav (04-ui-design §3). */
export function Fab({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Add transaction"
      data-testid="fab"
      className="fixed right-5 bottom-[calc(88px+env(safe-area-inset-bottom))] z-[21] flex size-14 items-center justify-center rounded-[18px] bg-accent text-on-accent shadow-fab md:hidden"
    >
      <Plus aria-hidden="true" size={24} />
    </button>
  );
}
