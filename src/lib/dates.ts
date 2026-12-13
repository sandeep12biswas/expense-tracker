/**
 * Dates are stored as local `YYYY-MM-DD` strings (no time zone) and shown the Indian way,
 * `DD MMM YYYY` (NFR-12). All work is done on the strings, so a device's time zone can never
 * shift a transaction to the previous or next day.
 */

export const MONTH_ABBREVIATIONS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export class DateError extends Error {
  override name = 'DateError';
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
}

export function isValidDate(year: number, month: number, day: number): boolean {
  return (
    Number.isInteger(year) &&
    year >= 1900 &&
    year <= 9999 &&
    Number.isInteger(month) &&
    month >= 1 &&
    month <= 12 &&
    Number.isInteger(day) &&
    day >= 1 &&
    day <= daysInMonth(year, month)
  );
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** `(2027, 1, 5)` → `'2027-01-05'`; throws for impossible dates such as 31 February. */
export function toIsoDate(year: number, month: number, day: number): string {
  if (!isValidDate(year, month, day)) {
    throw new DateError(`Not a real date: ${day}/${month}/${year}`);
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

function splitIso(iso: string): [number, number, number] {
  const match = ISO_DATE.exec(iso);
  const [year, month, day] = match
    ? [Number(match[1]), Number(match[2]), Number(match[3])]
    : [0, 0, 0];
  if (!match || !isValidDate(year, month, day)) {
    throw new DateError(`Not a YYYY-MM-DD date: ${iso}`);
  }
  return [year, month, day];
}

/** `'2027-01-05'` → `'05 Jan 2027'`. */
export function formatDate(iso: string): string {
  const [year, month, day] = splitIso(iso);
  return `${pad2(day)} ${MONTH_ABBREVIATIONS[month - 1]} ${year}`;
}

/** `'2027-01-05'` → `'05 Jan'`, for reminders within the current year (FR-72). */
export function formatDayMonth(iso: string): string {
  const [, month, day] = splitIso(iso);
  return `${pad2(day)} ${MONTH_ABBREVIATIONS[month - 1]}`;
}

export interface ParseImportDateOptions {
  /** Indian banks write day first; the import review's "Dates are MM/DD" toggle sets this to false. */
  dayFirst?: boolean;
  /** Year for dates written without one (`05 Jan`), taken from the statement period. */
  fallbackYear?: number;
}

const NUMERIC_DATE = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/;
const ISO_LIKE_DATE = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})$/;
const NAMED_MONTH_DATE = /^(\d{1,2})[\s-]+([A-Za-z]{3,9})\.?(?:[\s,-]+(\d{2}|\d{4}))?$/;

function expandYear(text: string): number {
  // Two-digit years on statements are this century: 26 → 2026.
  return text.length === 2 ? 2000 + Number(text) : Number(text);
}

function monthFromName(name: string): number {
  const lower = name.toLowerCase();
  const index = MONTH_ABBREVIATIONS.findIndex((abbr) => lower.startsWith(abbr.toLowerCase()));
  const full = [
    'january',
    'february',
    'march',
    'april',
    'may',
    'june',
    'july',
    'august',
    'september',
    'october',
    'november',
    'december',
  ][index];
  // Accept "Jan", "Jan.", "January", "Sept"; reject "Janxyz".
  if (index < 0 || !(full!.startsWith(lower) || (lower === 'sept' && index === 8))) {
    throw new DateError(`Unknown month: ${name}`);
  }
  return index + 1;
}

/**
 * Reads a date from a bank statement (03-design §5.3) and returns `YYYY-MM-DD`.
 * Ambiguous numeric dates are day-first by default: `03/04/2026` is 3 April 2026.
 */
export function parseImportDate(
  text: string,
  { dayFirst = true, fallbackYear }: ParseImportDateOptions = {},
): string {
  const value = text.trim().replace(/\s+/g, ' ');

  let match = ISO_LIKE_DATE.exec(value);
  if (match) {
    return toIsoDate(Number(match[1]), Number(match[2]), Number(match[3]));
  }

  match = NUMERIC_DATE.exec(value);
  if (match) {
    const [first, second, year] = [Number(match[1]), Number(match[2]), expandYear(match[3]!)];
    return dayFirst ? toIsoDate(year, second, first) : toIsoDate(year, first, second);
  }

  match = NAMED_MONTH_DATE.exec(value);
  if (match) {
    const month = monthFromName(match[2]!);
    const year = match[3] ? expandYear(match[3]) : fallbackYear;
    if (year === undefined) {
      throw new DateError(`"${text}" has no year and no statement year was given`);
    }
    return toIsoDate(year, month, Number(match[1]));
  }

  throw new DateError(`Unrecognised date: "${text}"`);
}
