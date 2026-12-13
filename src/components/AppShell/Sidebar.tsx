import { Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import brand from 'virtual:brand';
import { DueCount } from './DueCount';
import { NAV_ITEMS } from './navItems';

export interface SidebarProps {
  dueCount: number;
  onAdd: () => void;
  /** Sync status card at the bottom. */
  syncCard: ReactNode;
}

const tooltip =
  'pointer-events-none absolute top-1/2 left-full z-30 ml-3 hidden -translate-y-1/2 rounded-field bg-ink px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-surface md:group-hover:block md:group-focus-visible:block lg:hidden!';

/**
 * Sidebar (04-ui-design §3): icons only with tooltips at md (72 px), full with labels at lg
 * (240 px). Hidden on mobile, where the bottom nav and FAB take over.
 */
export function Sidebar({ dueCount, onAdd, syncCard }: SidebarProps) {
  return (
    <nav
      aria-label="Main"
      data-testid="sidebar"
      className="sticky top-0 hidden h-dvh w-[72px] shrink-0 flex-col gap-1 border-r border-border bg-surface px-3 py-4 md:flex lg:w-sidebar lg:py-5"
    >
      <div className="hidden items-center gap-2 px-3 pt-0.5 pb-[18px] lg:flex">
        <img
          src={`${import.meta.env.BASE_URL}${brand.logo}`}
          alt=""
          width={24}
          height={24}
          className="rounded-md"
          data-testid="brand-logo"
        />
        <span className="font-display text-[17px] font-bold" data-testid="brand-name">
          {brand.shortName}
        </span>
      </div>
      <button
        type="button"
        onClick={onAdd}
        aria-label="Add transaction"
        className="group relative mb-3 flex h-11 items-center justify-center gap-2 rounded-field bg-accent text-sm font-semibold text-on-accent hover:bg-accent-hover lg:px-3"
      >
        <Plus aria-hidden="true" size={16} />
        <span className="hidden lg:inline">Add transaction</span>
        <span role="tooltip" className={tooltip}>
          Add transaction
        </span>
      </button>
      {NAV_ITEMS.map(({ to, label, icon: Icon, dueBadge }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/'}
          aria-label={dueBadge && dueCount > 0 ? `${label}, ${dueCount} due` : label}
          className="group relative flex h-11 items-center justify-center gap-2.5 rounded-[10px] text-sm font-medium text-ink-2 no-underline hover:bg-surface-muted aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-need-text lg:justify-start lg:px-3"
        >
          <span className="relative inline-flex">
            <Icon aria-hidden="true" size={20} />
            {dueBadge && <DueCount count={dueCount} />}
          </span>
          <span className="hidden lg:inline">{label}</span>
          <span role="tooltip" className={tooltip}>
            {label}
          </span>
        </NavLink>
      ))}
      <div className="flex-1" />
      {syncCard}
    </nav>
  );
}
