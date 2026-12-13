import { Home, Star } from 'lucide-react';
import { cx } from './cx';

export type NeedWant = 'need' | 'want';

export interface NeedWantBadgeProps {
  kind: NeedWant;
  /** Set on a transaction whose kind differs from its category's default (FR-15). */
  overridden?: boolean;
}

/** NEED / WANT pill with an icon: never colour alone (NFR-11, 04-ui-design §4). */
export function NeedWantBadge({ kind, overridden }: NeedWantBadgeProps) {
  const need = kind === 'need';
  const Icon = need ? Home : Star;
  return (
    <span
      data-kind={kind}
      title={overridden ? 'Overridden' : undefined}
      className={cx(
        'inline-flex items-center gap-[3px] rounded-[5px] px-1.5 py-0.5 text-[10px] font-bold tracking-[0.06em] whitespace-nowrap',
        need ? 'bg-need-bg text-need-text' : 'bg-want-bg text-want-text',
      )}
    >
      <Icon aria-hidden="true" size={11} strokeWidth={2.5} />
      {need ? 'NEED' : 'WANT'}
      {overridden && (
        <>
          <span aria-hidden="true">✎</span>
          <span className="sr-only">(overridden)</span>
        </>
      )}
    </span>
  );
}
