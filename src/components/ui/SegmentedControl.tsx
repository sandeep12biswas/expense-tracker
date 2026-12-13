import type { ReactNode } from 'react';
import { cx } from './cx';

export interface Segment<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

export interface SegmentedControlProps<T extends string> {
  /** Accessible name of the group. */
  label: string;
  options: readonly Segment<T>[];
  value: T;
  onChange: (value: T) => void;
  /**
   * `track`: segments on a surface-muted track (Expense / Income). `outlined`: separate outlined
   * buttons (the Default / Need / Want selector), 04-ui-design §4.
   */
  variant?: 'track' | 'outlined';
}

/** Pressed-button group: role="group" + aria-pressed (04-ui-design §8). */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  variant = 'track',
}: SegmentedControlProps<T>) {
  const track = variant === 'track';
  return (
    <div
      role="group"
      aria-label={label}
      className={cx('grid gap-2', track && 'gap-0 rounded-field bg-surface-muted p-1')}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const pressed = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(o.value)}
            className={cx(
              'inline-flex items-center justify-center gap-1.5 text-sm font-semibold cursor-pointer',
              track
                ? 'h-10 rounded-[9px] text-ink-3 aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-seg'
                : 'h-11 rounded-field border-[1.5px] border-border-strong bg-surface text-[13px] text-ink-2 aria-pressed:border-ink aria-pressed:bg-ink aria-pressed:text-bg',
            )}
          >
            {o.icon}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
