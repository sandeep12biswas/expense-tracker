import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { cx } from './cx';

export type ButtonVariant = 'primary' | 'secondary' | 'text' | 'destructive';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  /** Leading icon (decorative). */
  icon?: ReactNode;
  fullWidth?: boolean;
}

const base =
  'inline-flex items-center justify-center gap-1.5 font-semibold text-sm cursor-pointer select-none disabled:cursor-not-allowed disabled:opacity-60';

/**
 * Buttons (04-ui-design §4). Primary: accent, 50 px / radius 14 on mobile, 44 px / radius 12
 * from md. Secondary: surface + border-strong. Text: ink-2. Destructive: negative text (deletes
 * are confirmed by an Undo toast, not a dialog — FR-14).
 */
const variants: Record<ButtonVariant, string> = {
  primary:
    'h-[50px] rounded-[14px] px-[18px] bg-accent text-on-accent hover:bg-accent-hover md:h-11 md:rounded-field',
  secondary:
    'h-11 rounded-field px-[18px] border border-border-strong bg-surface text-ink hover:bg-surface-muted',
  text: 'h-11 rounded-field px-3 bg-transparent text-ink-2 hover:bg-surface-muted',
  destructive: 'h-11 rounded-field px-3 bg-transparent text-negative hover:bg-surface-muted',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', icon, fullWidth, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      data-variant={variant}
      className={cx(base, variants[variant], fullWidth && 'w-full', className)}
      {...rest}
    >
      {icon}
      {children}
    </button>
  );
});
