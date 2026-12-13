import { NavLink } from 'react-router-dom';
import { DueCount } from './DueCount';
import { NAV_ITEMS } from './navItems';

/** Mobile bottom nav (< 768 px): Dashboard · Transactions · Import · Admin (04-ui-design §3). */
export function BottomNav({ dueCount }: { dueCount: number }) {
  return (
    <nav
      aria-label="Main"
      data-testid="bottom-nav"
      className="fixed inset-x-0 bottom-0 z-20 grid h-[72px] grid-cols-4 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {NAV_ITEMS.filter((item) => item.mobile).map(({ to, label, icon: Icon, dueBadge }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          aria-label={dueBadge && dueCount > 0 ? `${label}, ${dueCount} due` : undefined}
          className="flex min-h-11 flex-col items-center justify-center gap-[3px] text-[11px] font-medium text-ink-3 no-underline aria-[current=page]:font-semibold aria-[current=page]:text-accent"
        >
          <span className="relative inline-flex">
            <Icon aria-hidden="true" size={20} />
            {dueBadge && <DueCount count={dueCount} />}
          </span>
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
