import { useCallback, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import type { ExpenseDB } from '../../db/schema';
import type { SyncEngine } from '../../sync/engine';
import { AddTransactionDialog } from './AddTransactionDialog';
import { BottomNav } from './BottomNav';
import { Fab } from './Fab';
import { Header } from './Header';
import { pageTitle } from './navItems';
import { Sidebar } from './Sidebar';
import { SyncCard } from './SyncCard';
import { useAddShortcut } from './useAddShortcut';

export interface AppShellProps {
  database: ExpenseDB;
  engine: SyncEngine;
  /** The sync badge, shown in the header at every width. */
  syncBadge: ReactNode;
  /** Due/overdue EMIs and fixed expenses for the Admin badge (FR-72; counted by US-904). */
  dueCount?: number;
  children: ReactNode;
}

/**
 * Responsive app shell (US-009, 04-ui-design §3): bottom nav + FAB below 768 px, icon sidebar
 * at 768–1023 px, full sidebar from 1024 px. Content is capped at 1200 px.
 */
export function AppShell({ database, engine, syncBadge, dueCount = 0, children }: AppShellProps) {
  const { pathname } = useLocation();
  const [adding, setAdding] = useState(false);
  const openAdd = useCallback(() => setAdding(true), []);
  const closeAdd = useCallback(() => setAdding(false), []);
  useAddShortcut(openAdd);

  return (
    <div className="flex min-h-dvh">
      <Sidebar
        dueCount={dueCount}
        onAdd={openAdd}
        syncCard={<SyncCard database={database} engine={engine} />}
      />
      <div className="min-w-0 flex-1 pb-24 md:pb-10">
        <div className="mx-auto max-w-content px-4 md:px-8" data-testid="content">
          <Header title={pageTitle(pathname)} end={syncBadge} />
          <main>{children}</main>
        </div>
      </div>
      <BottomNav dueCount={dueCount} />
      <Fab onClick={openAdd} />
      {adding && <AddTransactionDialog database={database} onClose={closeAdd} />}
    </div>
  );
}
