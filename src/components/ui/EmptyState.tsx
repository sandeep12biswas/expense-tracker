import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  /** One line of help. */
  children: ReactNode;
  /** Primary action, e.g. "Import a statement". */
  action?: ReactNode;
}

/** Icon in a 56 px accent-soft tile, title, help and an action (04-ui-design §4). */
export function EmptyState({ icon: Icon, title, children, action }: EmptyStateProps) {
  return (
    <section className="flex flex-col items-center gap-3 rounded-card border border-border bg-surface px-6 py-8 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-accent-soft text-accent">
        <Icon aria-hidden="true" size={26} />
      </span>
      <h2 className="m-0 text-[15px] font-semibold">{title}</h2>
      <p className="m-0 max-w-sm text-sm text-ink-2">{children}</p>
      {action && <div className="mt-1">{action}</div>}
    </section>
  );
}
