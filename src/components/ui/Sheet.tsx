import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface SheetProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Actions row at the bottom (e.g. Cancel | Save). */
  footer?: ReactNode;
}

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Bottom sheet below 768 px (top radius 24, grab handle) and a centred 520 px modal from md
 * (04-ui-design §4). Esc and the backdrop close it; focus moves in on open, is kept inside
 * with Tab, and returns to the opener on close. The slide-in is skipped with reduced motion.
 */
export function Sheet({ open, title, onClose, children, footer }: SheetProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const autofocus = panel?.querySelector<HTMLElement>('[autofocus], [data-autofocus]');
    (autofocus ?? panel?.querySelector<HTMLElement>(FOCUSABLE) ?? panel)?.focus();

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== 'Tab' || !panel) return;
      const items = [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      opener?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-backdrop md:items-center"
      data-testid="sheet-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid="sheet"
        className="sheet-panel max-h-[94dvh] w-full overflow-auto rounded-t-sheet bg-surface px-5 pt-2.5 pb-6 shadow-sheet md:w-[520px] md:rounded-card md:px-7 md:pt-6"
      >
        <div
          aria-hidden="true"
          className="mx-auto mb-3.5 h-1 w-10 rounded-chip bg-border-strong md:hidden"
        />
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 id={titleId} className="m-0 font-display text-xl font-semibold">
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="inline-flex size-11 cursor-pointer items-center justify-center rounded-field bg-transparent text-ink hover:bg-surface-muted"
          >
            <X aria-hidden="true" size={20} />
          </button>
        </div>
        {children}
        {footer && <div className="mt-5 flex gap-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
