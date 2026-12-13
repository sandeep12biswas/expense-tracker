// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  MoneyError,
  addPaise,
  assertPaise,
  isPaise,
  parseRupees,
  sumPaise,
} from '../../src/lib/money';

// AC2: money is integer paise, never floating point.
describe('parseRupees (AC2)', () => {
  it.each([
    ['123456.78', 12345678],
    ['₹1,23,456.78', 12345678],
    ['1,234,567.5', 123456750],
    ['0.1', 10],
    ['0.10', 10],
    ['10', 1000],
    ['  ₹ 99.9 ', 9990],
    ['-5.5', -550],
    ['+7', 700],
    ['-0', 0],
    ['0', 0],
  ])('parses %j as %i paise', (text, paise) => {
    const value = parseRupees(text);
    expect(value).toBe(paise);
    expect(Number.isInteger(value)).toBe(true);
    expect(Object.is(value, -0)).toBe(false);
  });

  it('is exact where float arithmetic is not: ₹0.10 + ₹0.20 = 30 paise', () => {
    expect(0.1 + 0.2).not.toBe(0.3); // the float problem this avoids
    expect(addPaise(parseRupees('0.10'), parseRupees('0.20'))).toBe(30);
    expect(parseRupees('1.15')).toBe(115); // 1.15 * 100 === 114.99999999999999 in floats
  });

  it.each([
    '1.234',
    'abc',
    '',
    ' ',
    '1e3',
    '1.',
    '.5',
    '1,,000',
    ',100',
    '12-',
    '₹',
    'Infinity',
    'NaN',
  ])('rejects %j', (text) => {
    expect(() => parseRupees(text)).toThrow(MoneyError);
  });

  it('rejects amounts that cannot be held exactly', () => {
    expect(() => parseRupees('90071992547409.92')).toThrow(/too large/);
    expect(parseRupees('90071992547409.91')).toBe(Number.MAX_SAFE_INTEGER);
  });
});

describe('isPaise / assertPaise (AC2)', () => {
  it('accepts whole numbers of paise', () => {
    for (const value of [0, 1, -1, 12345678, Number.MAX_SAFE_INTEGER]) {
      expect(isPaise(value)).toBe(true);
    }
  });

  it.each([1.5, 0.1, NaN, Infinity, -Infinity, 2 ** 53, '100', null, undefined])(
    'rejects %j',
    (value) => {
      expect(isPaise(value)).toBe(false);
      expect(() => assertPaise(value, 'amountPaise')).toThrow(/amountPaise must be a whole number/);
    },
  );
});

describe('addPaise / sumPaise (AC2)', () => {
  it('sums integer amounts exactly', () => {
    expect(sumPaise([10, 20, 30, -5])).toBe(55);
    expect(sumPaise([])).toBe(0);
  });

  it('refuses a float in the input', () => {
    expect(() => sumPaise([100, 0.5])).toThrow(MoneyError);
    expect(() => addPaise(1.1, 1)).toThrow(MoneyError);
  });

  it('refuses totals beyond the safe integer range', () => {
    expect(() => addPaise(Number.MAX_SAFE_INTEGER, 1)).toThrow(/too large/);
  });
});
