import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('virtual:pwa-register', () => ({ registerSW: vi.fn(() => vi.fn()) }));

const { App } = await import('../../src/App');

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

describe('App routes', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each([
    ['/', 'Dashboard'],
    ['/transactions', 'Transactions'],
    ['/import', 'Import'],
    ['/admin', 'Admin'],
    ['/admin/categories', 'Admin'],
    ['/settings', 'Settings'],
  ])('%s shows the %s page title', (path, title) => {
    renderAt(path);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(title);
  });

  it('sends unknown paths to the Dashboard', () => {
    renderAt('/nope');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Dashboard');
  });

  it('Settings shows the version', () => {
    renderAt('/settings');
    expect(screen.getByText(/^Version \d+\.\d+\.\d+$/)).toBeInTheDocument();
  });

  it('Settings shows that it is online', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    renderAt('/settings');
    expect(screen.getByTestId('network-status')).toHaveTextContent('Online');
  });

  it('starts and reassures the user when opened offline (US-001 AC2)', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    renderAt('/settings');
    expect(screen.getByTestId('network-status')).toHaveTextContent(
      'Offline – everything still works',
    );
  });
});
