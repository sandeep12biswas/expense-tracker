import { createContext, useContext } from 'react';

export interface ToastOptions {
  message: string;
  /** Optional action such as "Undo" (FR-14). */
  action?: { label: string; onClick: () => void };
  /** Auto-hide delay; 5 s by default (04-ui-design §4). */
  duration?: number;
}

export interface ToastState extends ToastOptions {
  id: number;
}

export const ToastContext = createContext<((toast: ToastOptions) => void) | null>(null);

/** Shows a toast. Must be inside a ToastProvider. */
export function useToast(): (toast: ToastOptions) => void {
  const show = useContext(ToastContext);
  if (!show) throw new Error('useToast must be used inside <ToastProvider>');
  return show;
}

export const TOAST_DURATION_MS = 5000;
