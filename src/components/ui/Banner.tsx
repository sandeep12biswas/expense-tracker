import { AlertTriangle, Info, OctagonAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from './cx';

export type BannerTone = 'info' | 'warning' | 'error';

const tones: Record<BannerTone, { className: string; Icon: typeof Info }> = {
  info: { className: 'bg-accent-soft text-need-text', Icon: Info },
  warning: { className: 'bg-warning-bg text-warning-text', Icon: AlertTriangle },
  error: {
    className: 'bg-[color-mix(in_srgb,var(--negative)_12%,var(--surface))] text-negative',
    Icon: OctagonAlert,
  },
};

export interface BannerProps {
  tone?: BannerTone;
  children: ReactNode;
  /** Buttons or links at the end (e.g. Rejoin / Re-create). */
  actions?: ReactNode;
}

/** Full-width message inside the content, radius 12 (04-ui-design §4). Errors are announced. */
export function Banner({ tone = 'info', children, actions }: BannerProps) {
  const { className, Icon } = tones[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      data-tone={tone}
      className={cx(
        'flex flex-wrap items-center gap-2.5 rounded-field px-3.5 py-2.5 text-[13px]',
        className,
      )}
    >
      <Icon aria-hidden="true" size={18} className="shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}
