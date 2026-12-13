import { LayoutDashboard, List, Settings, Upload, Wrench, type LucideIcon } from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the mobile bottom nav (Settings is reached from Admin there, §3). */
  mobile: boolean;
  /** Carries the due/overdue count badge (FR-72). */
  dueBadge?: boolean;
}

/** Main navigation, 04-ui-design §3. One list for the sidebar and the bottom nav. */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, mobile: true },
  { to: '/transactions', label: 'Transactions', icon: List, mobile: true },
  { to: '/import', label: 'Import', icon: Upload, mobile: true },
  { to: '/admin', label: 'Admin', icon: Wrench, mobile: true, dueBadge: true },
  { to: '/settings', label: 'Settings', icon: Settings, mobile: false },
];

/** Page title for a path, shown in the header. */
export function pageTitle(pathname: string): string {
  const match = NAV_ITEMS.find((item) =>
    item.to === '/' ? pathname === '/' : pathname === item.to || pathname.startsWith(`${item.to}/`),
  );
  if (pathname === '/__gallery') return 'Components';
  return match?.label ?? 'Dashboard';
}
