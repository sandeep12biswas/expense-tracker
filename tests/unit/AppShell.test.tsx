import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../src/components/AppShell/AppShell';
import { ToastProvider } from '../../src/components/ui/Toast';
import { NAV_ITEMS, pageTitle } from '../../src/components/AppShell/navItems';
import { DESKTOP_QUERY } from '../../src/components/AppShell/useAddShortcut';
import { getSyncState } from '../../src/db/device';
import type { ExpenseDB } from '../../src/db/schema';
import type { SyncEngine, SyncEngineState } from '../../src/sync/engine';
import { freshDbName, openDb } from './dbHelpers';

function fakeEngine(): SyncEngine {
  const state: SyncEngineState = {
    running: false,
    last: null,
    failures: 0,
    retryAt: null,
    trigger: null,
  };
  return {
    getState: () => state,
    subscribe: () => () => {},
    sync: vi.fn(),
    schedule: vi.fn(),
    start: vi.fn(() => () => {}),
  } as unknown as SyncEngine;
}

/** jsdom has no layout: matchMedia decides "desktop" for the N shortcut. */
function setDesktop(desktop: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === DESKTOP_QUERY ? desktop : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

let db: ExpenseDB;

function renderShell(path = '/', dueCount = 0) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ToastProvider>
        <AppShell
          database={db}
          engine={fakeEngine()}
          syncBadge={<button type="button">Synced</button>}
          dueCount={dueCount}
        >
          <input aria-label="Search" />
        </AppShell>
      </ToastProvider>
    </MemoryRouter>,
  );
}

beforeEach(async () => {
  db = openDb(freshDbName());
  await getSyncState(db);
  setDesktop(true);
});

afterEach(() => vi.unstubAllGlobals());

describe('navigation items (US-009 AC1, AC3)', () => {
  it('bottom nav has Dashboard · Transactions · Import · Admin, in that order', () => {
    renderShell();
    const links = within(screen.getByTestId('bottom-nav')).getAllByRole('link');
    expect(links.map((l) => l.textContent)).toEqual([
      'Dashboard',
      'Transactions',
      'Import',
      'Admin',
    ]);
  });

  it('sidebar has the five labelled items, brand and Add transaction button', () => {
    renderShell();
    const sidebar = screen.getByTestId('sidebar');
    expect(
      within(sidebar)
        .getAllByRole('link')
        .map((l) => l.getAttribute('aria-label')),
    ).toEqual(['Dashboard', 'Transactions', 'Import', 'Admin', 'Settings']);
    expect(within(sidebar).getByRole('button', { name: 'Add transaction' })).toBeInTheDocument();
    expect(within(sidebar).getByTestId('brand-name')).toHaveTextContent('Family Expenses');
    expect(within(sidebar).getByTestId('brand-logo')).toHaveAttribute('src', '/icon.svg');
    expect(within(sidebar).getByTestId('sync-card')).toHaveTextContent('Not syncing');
  });

  it('every sidebar item has a tooltip for the icon-only width (AC2)', () => {
    renderShell();
    const tips = within(screen.getByTestId('sidebar')).getAllByRole('tooltip', { hidden: true });
    expect(tips.map((t) => t.textContent)).toEqual([
      'Add transaction',
      'Dashboard',
      'Transactions',
      'Import',
      'Admin',
      'Settings',
    ]);
  });

  it('the header shows the page title and the sync badge slot', () => {
    renderShell('/import');
    const header = screen.getByTestId('app-header');
    expect(within(header).getByRole('heading', { level: 1 })).toHaveTextContent('Import');
    expect(within(header).getByRole('button', { name: 'Synced' })).toBeInTheDocument();
  });

  it('the FAB opens Add transaction (AC1)', async () => {
    renderShell();
    await userEvent.click(screen.getByTestId('fab'));
    expect(screen.getByRole('dialog', { name: 'Add transaction' })).toBeInTheDocument();
  });

  it('pageTitle maps nested routes to their section', () => {
    expect(pageTitle('/')).toBe('Dashboard');
    expect(pageTitle('/admin/categories')).toBe('Admin');
    expect(pageTitle('/transactionsX')).toBe('Dashboard');
    expect(NAV_ITEMS).toHaveLength(5);
  });
});

describe('active item and due badge (US-009 AC4, FR-72)', () => {
  it.each([
    ['/', 'Dashboard'],
    ['/transactions', 'Transactions'],
    ['/admin/categories', 'Admin'],
    ['/settings', 'Settings'],
  ])('at %s only %s is aria-current="page" in the sidebar', (path, label) => {
    renderShell(path);
    const current = within(screen.getByTestId('sidebar'))
      .getAllByRole('link')
      .filter((l) => l.getAttribute('aria-current') === 'page');
    expect(current.map((l) => l.getAttribute('aria-label'))).toEqual([label]);
  });

  it('marks the active bottom-nav item too', () => {
    renderShell('/import');
    const nav = within(screen.getByTestId('bottom-nav'));
    expect(nav.getByRole('link', { name: 'Import' })).toHaveAttribute('aria-current', 'page');
    expect(nav.getByRole('link', { name: 'Dashboard' })).not.toHaveAttribute('aria-current');
  });

  it('shows the Admin due count only when something is due', () => {
    const { unmount } = renderShell('/', 0);
    expect(screen.queryAllByTestId('due-count')).toHaveLength(0);
    unmount();
    renderShell('/', 4);
    expect(screen.getAllByTestId('due-count').map((e) => e.textContent)).toEqual(['4', '4']);
    expect(
      within(screen.getByTestId('sidebar')).getByRole('link', { name: 'Admin, 4 due' }),
    ).toBeInTheDocument();
  });
});

describe('N opens Add transaction on desktop (US-009 AC4)', () => {
  it('opens on N when focus is not in a field, and Esc closes it', async () => {
    renderShell();
    await userEvent.keyboard('n');
    expect(screen.getByRole('dialog', { name: 'Add transaction' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is ignored while typing in a field', async () => {
    renderShell();
    await userEvent.click(screen.getByRole('textbox', { name: 'Search' }));
    await userEvent.keyboard('n');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Search' })).toHaveValue('n');
  });

  it('is ignored with a modifier key (Ctrl+N stays the browser shortcut)', async () => {
    renderShell();
    await userEvent.keyboard('{Control>}n{/Control}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('is ignored on mobile widths, where the FAB is the way in', async () => {
    setDesktop(false);
    renderShell();
    await userEvent.keyboard('n');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('the sidebar button opens it too', async () => {
    renderShell();
    await userEvent.click(
      within(screen.getByTestId('sidebar')).getByRole('button', { name: 'Add transaction' }),
    );
    expect(screen.getByRole('dialog', { name: 'Add transaction' })).toBeInTheDocument();
  });
});
