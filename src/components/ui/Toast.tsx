import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  TOAST_DURATION_MS,
  ToastContext,
  type ToastOptions,
  type ToastState,
} from './toastContext';

/** Hosts one toast at a time; a new one replaces the current one. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const nextId = useRef(0);
  const show = useCallback((options: ToastOptions) => {
    nextId.current += 1;
    setToast({ ...options, id: nextId.current });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.duration ?? TOAST_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[calc(88px+env(safe-area-inset-bottom))] z-50 flex justify-center px-4 md:bottom-6"
      >
        {toast && (
          <Toast
            key={toast.id}
            message={toast.message}
            action={
              toast.action && {
                label: toast.action.label,
                onClick: () => {
                  toast.action?.onClick();
                  setToast(null);
                },
              }
            }
          />
        )}
      </div>
    </ToastContext.Provider>
  );
}

/** The toast itself: ink background, light text, optional action. */
export function Toast({ message, action }: Pick<ToastOptions, 'message' | 'action'>) {
  return (
    <div
      data-testid="toast"
      className="pointer-events-auto flex min-h-12 max-w-[480px] items-center gap-3 rounded-field bg-ink py-2 pr-2 pl-4 text-sm text-surface shadow-pop"
    >
      <span className="flex-1">{message}</span>
      {action && (
        <button
          type="button"
          onClick={action.onClick}
          className="h-11 cursor-pointer rounded-field bg-transparent px-3 font-bold text-surface underline underline-offset-2 hover:bg-ink-2"
        >
          {action.label}
        </button>
      )}
    </div>
  );
}
