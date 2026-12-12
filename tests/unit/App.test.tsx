import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('virtual:pwa-register', () => ({ registerSW: vi.fn(() => vi.fn()) }));

const { App } = await import('../../src/App');

describe('App shell', () => {
  afterEach(() => vi.restoreAllMocks());

  it('renders the app name and version', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Family Expense Tracker');
    expect(screen.getByText(/^Version \d+\.\d+\.\d+$/)).toBeInTheDocument();
  });

  it('shows that it is online', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    render(<App />);
    expect(screen.getByTestId('network-status')).toHaveTextContent('Online');
  });

  it('starts and reassures the user when opened offline (AC2)', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(<App />);
    expect(screen.getByTestId('network-status')).toHaveTextContent(
      'Offline – everything still works',
    );
  });
});
