import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../../../src/components/ui/Button';

// US-010 AC1: four variants per 04-ui-design §4, tokens only.
describe('Button', () => {
  it.each([
    [
      'primary',
      ['bg-accent', 'text-on-accent', 'h-[50px]', 'md:h-11', 'rounded-[14px]', 'md:rounded-field'],
    ],
    ['secondary', ['bg-surface', 'border-border-strong', 'h-11']],
    ['text', ['text-ink-2', 'bg-transparent']],
    ['destructive', ['text-negative']],
  ] as const)('%s variant uses its token classes', (variant, classes) => {
    render(<Button variant={variant}>Go</Button>);
    const button = screen.getByRole('button', { name: 'Go' });
    for (const c of classes) expect(button).toHaveClass(c);
    expect(button).toHaveAttribute('data-variant', variant);
  });

  it('defaults to a non-submitting secondary button', () => {
    render(<Button>Go</Button>);
    const button = screen.getByRole('button');
    expect(button).toHaveAttribute('type', 'button');
    expect(button).toHaveAttribute('data-variant', 'secondary');
  });

  it('clicks, and does nothing when disabled', async () => {
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Go</Button>);
    await userEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(
      <Button onClick={onClick} disabled>
        Go
      </Button>,
    );
    await userEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders the icon and full width', () => {
    render(
      <Button icon={<svg data-testid="icon" />} fullWidth>
        Add
      </Button>,
    );
    expect(screen.getByTestId('icon')).toBeInTheDocument();
    expect(screen.getByRole('button')).toHaveClass('w-full');
  });
});
