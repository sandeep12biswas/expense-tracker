import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { SegmentedControl } from '../../../src/components/ui/SegmentedControl';

function Kind({ variant }: { variant?: 'track' | 'outlined' }) {
  const [value, setValue] = useState<'default' | 'need' | 'want'>('default');
  return (
    <SegmentedControl
      label="Need or Want"
      variant={variant}
      value={value}
      onChange={setValue}
      options={[
        { value: 'default', label: 'Default' },
        { value: 'need', label: 'Need' },
        { value: 'want', label: 'Want' },
      ]}
    />
  );
}

// US-010 AC4: role="group" + aria-pressed.
describe('SegmentedControl', () => {
  it('is a labelled group of pressed buttons, exactly one pressed', async () => {
    render(<Kind />);
    expect(screen.getByRole('group', { name: 'Need or Want' })).toBeInTheDocument();
    const pressed = () =>
      screen.getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true');
    expect(pressed().map((b) => b.textContent)).toEqual(['Default']);
    await userEvent.click(screen.getByRole('button', { name: 'Want' }));
    expect(pressed().map((b) => b.textContent)).toEqual(['Want']);
    expect(screen.getByRole('button', { name: 'Default' })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
  });

  it('track variant sits on surface-muted; outlined variant uses separate bordered buttons', () => {
    const { unmount } = render(<Kind />);
    expect(screen.getByRole('group')).toHaveClass('bg-surface-muted');
    expect(screen.getByRole('button', { name: 'Need' })).toHaveClass('aria-pressed:shadow-seg');
    unmount();
    render(<Kind variant="outlined" />);
    expect(screen.getByRole('group')).not.toHaveClass('bg-surface-muted');
    expect(screen.getByRole('button', { name: 'Need' })).toHaveClass('border-border-strong');
  });

  it('is keyboard operable', async () => {
    render(<Kind />);
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Need' })).toHaveAttribute('aria-pressed', 'true');
  });
});
