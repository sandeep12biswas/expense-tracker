import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../../../src/components/ui/Toast';
import { useToast, type ToastOptions } from '../../../src/components/ui/toastContext';

function Trigger(props: ToastOptions) {
  const show = useToast();
  return (
    <button type="button" onClick={() => show(props)}>
      Show
    </button>
  );
}

afterEach(() => vi.useRealTimers());

// US-010 AC1: Toast — ink background, optional action, auto-hide 5 s.
describe('Toast', () => {
  it('shows the message in a live region and hides after 5 s', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger message="Expense deleted" />
      </ToastProvider>,
    );
    act(() => screen.getByRole('button', { name: 'Show' }).click());
    const toast = screen.getByTestId('toast');
    expect(toast).toHaveTextContent('Expense deleted');
    expect(toast).toHaveClass('bg-ink', 'text-surface');
    expect(screen.getByRole('status')).toContainElement(toast);
    act(() => vi.advanceTimersByTime(4999));
    expect(screen.getByTestId('toast')).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });

  it('runs the action and closes', async () => {
    const undo = vi.fn();
    render(
      <ToastProvider>
        <Trigger message="Expense deleted" action={{ label: 'Undo', onClick: undo }} />
      </ToastProvider>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show' }));
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });

  it('a new toast replaces the current one and restarts the timer', () => {
    vi.useFakeTimers();
    render(
      <ToastProvider>
        <Trigger message="Saved" duration={1000} />
      </ToastProvider>,
    );
    act(() => screen.getByRole('button').click());
    act(() => vi.advanceTimersByTime(800));
    act(() => screen.getByRole('button').click());
    act(() => vi.advanceTimersByTime(800));
    expect(screen.getAllByTestId('toast')).toHaveLength(1);
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
  });

  it('useToast outside the provider is a programming error', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Trigger message="x" />)).toThrow(/inside <ToastProvider>/);
  });
});
