import { render, screen } from '@testing-library/react';
import { Inbox } from 'lucide-react';
import { describe, expect, it } from 'vitest';
import { Banner } from '../../../src/components/ui/Banner';
import { DueStatus } from '../../../src/components/ui/DueStatus';
import { dueLabel, type DueState } from '../../../src/components/ui/dueState';
import { EmptyState } from '../../../src/components/ui/EmptyState';
import { NeedWantBadge } from '../../../src/components/ui/NeedWantBadge';

// US-010 AC2: Need/Want and due status always carry text and an icon.
describe('NeedWantBadge', () => {
  it.each([
    ['need', 'NEED', 'bg-need-bg', 'text-need-text', 'lucide-house'],
    ['want', 'WANT', 'bg-want-bg', 'text-want-text', 'lucide-star'],
  ] as const)('%s shows %s text and its icon', (kind, text, bg, fg, icon) => {
    const { container } = render(<NeedWantBadge kind={kind} />);
    const badge = screen.getByText(text);
    expect(badge).toHaveClass(bg, fg);
    expect(container.querySelector(`svg.${icon}`)).not.toBeNull();
    expect(badge).not.toHaveAttribute('title');
  });

  it('marks an overridden kind with ✎, a title and screen-reader text', () => {
    render(<NeedWantBadge kind="want" overridden />);
    const badge = screen.getByTitle('Overridden');
    expect(badge).toHaveTextContent('WANT✎(overridden)');
  });
});

describe('DueStatus', () => {
  const states: Array<[DueState, string, string]> = [
    [{ kind: 'paid' }, 'Paid', 'lucide-check'],
    [{ kind: 'due-in', days: 3 }, 'Due in 3 days', 'lucide-clock'],
    [{ kind: 'due-in', days: 1 }, 'Due in 1 day', 'lucide-clock'],
    [{ kind: 'due-today' }, 'Due today', 'lucide-bell'],
    [{ kind: 'overdue' }, 'Overdue', 'lucide-triangle-alert'],
    [{ kind: 'paused' }, 'Paused', 'lucide-pause'],
    [{ kind: 'upcoming' }, 'Upcoming', 'lucide-calendar'],
  ];

  it.each(states)('%o shows "%s" with an icon', (state, label, icon) => {
    const { container } = render(<DueStatus state={state} />);
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(container.querySelector(`svg.${icon}`)).not.toBeNull();
    expect(dueLabel(state)).toBe(label);
  });

  it('overdue is white-on-negative, as specified', () => {
    render(<DueStatus state={{ kind: 'overdue' }} />);
    expect(screen.getByText('Overdue')).toHaveClass('bg-negative', 'text-surface');
  });
});

describe('Banner and EmptyState (US-010 AC1)', () => {
  it.each([
    ['info', 'status', 'bg-accent-soft'],
    ['warning', 'status', 'bg-warning-bg'],
    ['error', 'alert', 'text-negative'],
  ] as const)('%s banner has role %s and its tone', (tone, role, cls) => {
    render(
      <Banner tone={tone} actions={<button type="button">Fix</button>}>
        Message
      </Banner>,
    );
    const banner = screen.getByRole(role);
    expect(banner).toHaveTextContent('Message');
    expect(banner).toHaveClass(cls, 'rounded-field');
    expect(banner.querySelector('svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Fix' })).toBeInTheDocument();
  });

  it('EmptyState shows an icon tile, title, help and action', () => {
    const { container } = render(
      <EmptyState icon={Inbox} title="Nothing yet" action={<button type="button">Import</button>}>
        Import a statement.
      </EmptyState>,
    );
    expect(screen.getByRole('heading', { name: 'Nothing yet' })).toBeInTheDocument();
    expect(screen.getByText('Import a statement.')).toBeInTheDocument();
    expect(container.querySelector('.size-14.bg-accent-soft svg')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Import' })).toBeInTheDocument();
  });
});
