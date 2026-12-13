/**
 * Money is always an integer number of paise (₹1 = 100 paise), never a float (NFR-08, ADR-006).
 * Amounts typed by the user or read from statements are parsed from text with integer arithmetic,
 * so values such as ₹0.10 + ₹0.20 are exact.
 */
export type Paise = number;

export class MoneyError extends Error {
  override name = 'MoneyError';
}

/** `true` for a whole, safe-integer number of paise. Rejects 1.5, NaN, Infinity and 2^53. */
export function isPaise(value: unknown): value is Paise {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function assertPaise(value: unknown, field = 'amount'): asserts value is Paise {
  if (!isPaise(value)) {
    throw new MoneyError(`${field} must be a whole number of paise, got ${String(value)}`);
  }
}

// Optional sign, optional ₹, digits with optional comma grouping (Indian or Western), up to 2 decimals.
const RUPEES = /^([+-]?)\s*₹?\s*(\d+(?:,\d+)*)(?:\.(\d{1,2}))?$/;

/**
 * Parses a rupee amount written as text into paise, without floating-point arithmetic.
 * `'₹1,23,456.78'` → `12345678`, `'0.1'` → `10`, `'-5.5'` → `-550`.
 */
export function parseRupees(text: string): Paise {
  const match = RUPEES.exec(text.trim());
  if (!match) {
    throw new MoneyError(`"${text}" is not a rupee amount`);
  }
  const [, sign, whole = '', fraction = ''] = match;
  const paise = BigInt(whole.replaceAll(',', '')) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (paise > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new MoneyError(`"${text}" is too large`);
  }
  const value = Number(paise);
  return sign === '-' && value !== 0 ? -value : value;
}

/** Adds paise amounts, refusing non-integers and results that would lose precision. */
export function addPaise(a: Paise, b: Paise): Paise {
  assertPaise(a);
  assertPaise(b);
  const total = a + b;
  if (!Number.isSafeInteger(total)) {
    throw new MoneyError('Total is too large to represent exactly');
  }
  return total;
}

export function sumPaise(values: Iterable<Paise>): Paise {
  let total = 0;
  for (const value of values) {
    total = addPaise(total, value);
  }
  return total;
}

/** U+2212, the true minus sign the UI spec asks for (04-ui-design §2.3). */
export const MINUS = '−';

export interface FormatRupeesOptions {
  /** 2 (default) for forms and import review, 0 for summaries (rounded half away from zero). */
  decimals?: 0 | 2;
  /**
   * `auto` (default): `−` for negatives only. `always`: also `+` for positives (credits).
   * `never`: the absolute value.
   */
  sign?: 'auto' | 'always' | 'never';
}

/** Groups digits the Indian way: `12345678` → `1,23,45,678`. */
export function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ',');
  return `${head},${digits.slice(-3)}`;
}

/**
 * Formats paise as Indian rupees (NFR-12): `12345678` → `₹1,23,456.78`, `-45600` → `−₹456.00`.
 * Uses integer arithmetic only, so it is exact for every safe-integer amount.
 */
export function formatRupees(
  paise: Paise,
  { decimals = 2, sign = 'auto' }: FormatRupeesOptions = {},
): string {
  assertPaise(paise);
  const negative = paise < 0;
  let abs = BigInt(Math.abs(paise));
  if (decimals === 0) abs = ((abs + 50n) / 100n) * 100n;

  const rupees = groupIndian(String(abs / 100n));
  const body = decimals === 0 ? `₹${rupees}` : `₹${rupees}.${String(abs % 100n).padStart(2, '0')}`;

  if (abs === 0n || sign === 'never') return body;
  if (negative) return `${MINUS}${body}`;
  return sign === 'always' ? `+${body}` : body;
}
