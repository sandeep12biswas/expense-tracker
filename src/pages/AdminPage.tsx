import { ChevronRight, Settings } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PlaceholderPage } from './PlaceholderPage';

/**
 * Admin hub placeholder. On mobile, Settings is reached from here (04-ui-design §3), so the
 * link is in place now; the hub cards and tabs arrive with US-701.
 */
export function AdminPage() {
  return (
    <div className="grid gap-4">
      <PlaceholderPage story="US-701 (Admin)" />
      <Link
        to="/settings"
        className="flex min-h-11 items-center gap-3 rounded-card border border-border bg-surface px-5 py-3 text-ink no-underline"
      >
        <Settings aria-hidden="true" size={20} className="text-ink-2" />
        <span className="flex-1 font-semibold">Settings</span>
        <ChevronRight aria-hidden="true" size={18} className="text-ink-3" />
      </Link>
    </div>
  );
}
