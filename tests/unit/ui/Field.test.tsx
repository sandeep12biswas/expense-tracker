import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Field, SelectField } from '../../../src/components/ui/Field';

// US-010 AC1: Field per 04-ui-design §4 — label above, 48 px input, error below with an icon.
describe('Field', () => {
  it('labels the input and sizes it per spec', () => {
    render(<Field label="Description" defaultValue="Milk" />);
    const input = screen.getByRole('textbox', { name: 'Description' });
    expect(input).toHaveValue('Milk');
    expect(input).toHaveClass('h-12', 'rounded-field', 'border-border-strong');
    expect(input).not.toHaveAttribute('aria-invalid');
  });

  it('shows an error with an icon and links it to the input', () => {
    render(<Field label="Amount" error="Enter an amount above ₹0" />);
    const input = screen.getByRole('textbox', { name: 'Amount' });
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription('Enter an amount above ₹0');
    const message = screen.getByText('Enter an amount above ₹0');
    expect(message).toHaveClass('text-negative');
    expect(message.querySelector('svg')).not.toBeNull();
  });

  it('shows a hint when there is no error', () => {
    render(<Field label="Notes" hint="Optional" />);
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveAccessibleDescription('Optional');
  });

  it('SelectField renders options with the same frame', () => {
    render(
      <SelectField
        label="Category"
        defaultValue="b"
        options={[
          { value: 'a', label: 'Groceries' },
          { value: 'b', label: 'Rent' },
        ]}
        error="Pick a category"
      />,
    );
    const select = screen.getByRole('combobox', { name: 'Category' });
    expect(select).toHaveValue('b');
    expect(select).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getAllByRole('option')).toHaveLength(2);
  });
});
