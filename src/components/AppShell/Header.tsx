import type { ReactNode } from 'react';

export interface HeaderProps {
  title: string;
  /** Replaces the title on Dashboard/Transactions once the MonthPicker lands (US-501, US-207). */
  start?: ReactNode;
  /** Right side: the sync badge. */
  end: ReactNode;
}

/** Page header, the same at every width (04-ui-design §3): title or month picker + sync badge. */
export function Header({ title, start, end }: HeaderProps) {
  return (
    <header
      data-testid="app-header"
      className="flex items-center justify-between gap-3 px-1 pt-[max(14px,env(safe-area-inset-top))] pb-3 md:px-0 md:pt-6 md:pb-4"
    >
      {start ?? (
        <h1 className="m-0 font-display text-2xl leading-tight font-semibold tracking-[-0.01em] md:text-[28px]">
          {title}
        </h1>
      )}
      {end}
    </header>
  );
}
