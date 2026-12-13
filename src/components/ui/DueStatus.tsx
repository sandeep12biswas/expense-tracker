import { AlertTriangle, Bell, Calendar, Check, Clock, Pause, type LucideIcon } from 'lucide-react';
import { cx } from './cx';
import { dueLabel, type DueState } from './dueState';

export type { DueState } from './dueState';

const styles: Record<DueState['kind'], { Icon: LucideIcon; className: string }> = {
  // The mockup's need-bg fill makes positive text 4.3:1; on surface it passes AA.
  paid: { Icon: Check, className: 'border border-border bg-surface text-positive' },
  'due-in': { Icon: Clock, className: 'bg-want-bg text-want-text' },
  'due-today': { Icon: Bell, className: 'bg-warning-bg text-warning-text' },
  overdue: { Icon: AlertTriangle, className: 'bg-negative text-surface' },
  paused: { Icon: Pause, className: 'bg-surface-muted text-ink-3' },
  upcoming: { Icon: Calendar, className: 'bg-surface-muted text-ink-2' },
};

/** Due status pill: icon + text, never colour only (04-ui-design §4 DueStatus). */
export function DueStatus({ state }: { state: DueState }) {
  const { Icon, className } = styles[state.kind];
  return (
    <span
      data-kind={state.kind}
      className={cx(
        'inline-flex items-center gap-1 rounded-chip px-2 py-0.5 text-xs font-semibold whitespace-nowrap',
        className,
      )}
    >
      <Icon aria-hidden="true" size={13} />
      {dueLabel(state)}
    </span>
  );
}
