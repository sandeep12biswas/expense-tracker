import type { Category, Transaction } from '../../db/schema';
import { formatDayMonth } from '../../lib/dates';
import { formatRupees } from '../../lib/money';
import { effectiveKind } from '../../lib/transactions';
import { cx } from '../ui/cx';
import { NeedWantBadge } from '../ui/NeedWantBadge';

export interface TxnRowProps {
  txn: Transaction;
  categories: ReadonlyMap<string, Category>;
}

/** One transaction (04-ui-design §4 TxnRow): tile, description, meta line, amount. */
export function TxnRow({ txn, categories }: TxnRowProps) {
  const category = txn.categoryId ? categories.get(txn.categoryId) : undefined;
  const credit = txn.direction === 'credit';
  const excluded = Boolean(category?.excludeFromSpend);
  const kind = effectiveKind(txn, categories);
  const title = txn.description || category?.name || 'Uncategorized';
  return (
    <li className="flex items-center gap-3 border-b border-border px-1 py-3 last:border-b-0">
      <span
        aria-hidden="true"
        className={cx(
          'flex size-10 shrink-0 items-center justify-center rounded-field text-lg',
          category ? 'bg-surface-muted' : 'bg-warning-bg font-bold text-warning-text',
        )}
      >
        {category ? category.icon : '?'}
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 truncate text-[15px] font-semibold">{title}</p>
        <p className="m-0 flex items-center gap-1.5 text-xs text-ink-3">
          <span>{formatDayMonth(txn.date)}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{category?.name ?? 'Uncategorized'}</span>
          {!credit && !excluded && (
            <NeedWantBadge kind={kind} overridden={txn.needWantOverride !== null} />
          )}
        </p>
      </div>
      <span
        className={cx(
          'shrink-0 font-display text-[15px] font-semibold tabular-nums',
          credit ? 'text-positive' : excluded ? 'text-ink-3' : 'text-ink',
        )}
      >
        {credit
          ? formatRupees(txn.amountPaise, { sign: 'always' })
          : formatRupees(-txn.amountPaise, { sign: excluded ? 'never' : 'auto' })}
      </span>
    </li>
  );
}
