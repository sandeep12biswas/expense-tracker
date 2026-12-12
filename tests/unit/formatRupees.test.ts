// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MINUS, MoneyError, formatRupees, groupIndian, parseRupees } from '../../src/lib/money';

// AC1: ₹123456.78 is displayed as ₹1,23,456.78 (Indian digit grouping, NFR-12).
describe('formatRupees (AC1)', () => {
  it('shows ₹123456.78 as ₹1,23,456.78', () => {
    expect(formatRupees(parseRupees('123456.78'))).toBe('₹1,23,456.78');
  });

  it.each([
    [0, '₹0.00'],
    [5, '₹0.05'],
    [99, '₹0.99'],
    [100, '₹1.00'],
    [99999, '₹999.99'],
    [100000, '₹1,000.00'],
    [10000000, '₹1,00,000.00'],
    [1000000000, '₹1,00,00,000.00'], // one crore
    [12345678901, '₹12,34,56,789.01'],
    [Number.MAX_SAFE_INTEGER, '₹9,00,71,99,25,47,409.91'],
  ])('formats %i paise as %s', (paise, text) => {
    expect(formatRupees(paise)).toBe(text);
  });

  it('marks debits with a true minus and credits with a plus when asked', () => {
    expect(formatRupees(-45600)).toBe(`${MINUS}₹456.00`);
    expect(MINUS).toBe('−');
    expect(formatRupees(10000000, { sign: 'always', decimals: 0 })).toBe('+₹1,00,000');
    expect(formatRupees(-45600, { sign: 'always', decimals: 0 })).toBe(`${MINUS}₹456`);
    expect(formatRupees(-45600, { sign: 'never' })).toBe('₹456.00');
    expect(formatRupees(0, { sign: 'always' })).toBe('₹0.00');
  });

  it('rounds to whole rupees half away from zero for summaries', () => {
    expect(formatRupees(5104950, { decimals: 0 })).toBe('₹51,050');
    expect(formatRupees(5104949, { decimals: 0 })).toBe('₹51,049');
    expect(formatRupees(-150, { decimals: 0 })).toBe(`${MINUS}₹2`);
    expect(formatRupees(-49, { decimals: 0 })).toBe('₹0'); // no "−₹0"
  });

  it('refuses amounts that are not integer paise', () => {
    expect(() => formatRupees(12.5)).toThrow(MoneyError);
    expect(() => formatRupees(NaN)).toThrow(MoneyError);
  });

  it("agrees with the platform's en-IN grouping for random amounts", () => {
    const intl = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      minimumFractionDigits: 2,
    });
    let seed = 42;
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed;
    };
    for (let i = 0; i < 2000; i += 1) {
      const paise = (random() * 4096 + (random() % 4096)) % 1e12; // up to ₹1,000 crore
      expect(formatRupees(paise)).toBe(intl.format(paise / 100));
    }
  });
});

describe('groupIndian', () => {
  it.each([
    ['', ''],
    ['1', '1'],
    ['123', '123'],
    ['1234', '1,234'],
    ['12345', '12,345'],
    ['123456', '1,23,456'],
    ['1234567', '12,34,567'],
    ['12345678', '1,23,45,678'],
  ])('%j → %j', (digits, grouped) => {
    expect(groupIndian(digits)).toBe(grouped);
  });
});
