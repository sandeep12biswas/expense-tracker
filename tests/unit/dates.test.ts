// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  DateError,
  daysInMonth,
  formatDate,
  formatDayMonth,
  isValidDate,
  parseImportDate,
  toIsoDate,
} from '../../src/lib/dates';

// AC2: dates are displayed as DD MMM YYYY.
describe('formatDate (AC2)', () => {
  it('shows 2027-01-05 as 05 Jan 2027', () => {
    expect(formatDate('2027-01-05')).toBe('05 Jan 2027');
  });

  it.each([
    ['2026-02-28', '28 Feb 2026'],
    ['2028-02-29', '29 Feb 2028'],
    ['2026-12-31', '31 Dec 2026'],
    ['2026-09-09', '09 Sep 2026'],
  ])('%s → %s', (iso, text) => {
    expect(formatDate(iso)).toBe(text);
  });

  it('is independent of the device time zone', () => {
    const original = process.env.TZ;
    try {
      for (const tz of ['Asia/Kolkata', 'America/Los_Angeles', 'Pacific/Kiritimati']) {
        process.env.TZ = tz;
        expect(formatDate('2027-01-01')).toBe('01 Jan 2027');
      }
    } finally {
      process.env.TZ = original;
    }
  });

  it('has a short form for reminders', () => {
    expect(formatDayMonth('2027-01-05')).toBe('05 Jan');
  });

  it.each(['2027-1-5', '05/01/2027', '2027-02-30', '2027-13-01', '', 'not a date'])(
    'rejects %j',
    (value) => {
      expect(() => formatDate(value)).toThrow(DateError);
      expect(() => formatDayMonth(value)).toThrow(DateError);
    },
  );
});

// AC3: imported ambiguous dates such as 03/04/2026 are read as 3 April 2026 (DD/MM) by default.
describe('parseImportDate (AC3)', () => {
  it('reads 03/04/2026 as 3 April 2026 by default', () => {
    expect(parseImportDate('03/04/2026')).toBe('2026-04-03');
  });

  it('reads it as 4 March when the review screen switches to MM/DD', () => {
    expect(parseImportDate('03/04/2026', { dayFirst: false })).toBe('2026-03-04');
  });

  it.each([
    ['03/04/2026', '2026-04-03'], // DD/MM/YYYY
    ['03-04-2026', '2026-04-03'], // DD-MM-YYYY
    ['03/04/26', '2026-04-03'], // DD/MM/YY
    ['03-04-26', '2026-04-03'], // DD-MM-YY
    ['03.04.2026', '2026-04-03'], // DD.MM.YYYY
    ['3/4/2026', '2026-04-03'],
    ['05 Jan 2027', '2027-01-05'], // DD MMM YYYY
    ['05-Jan-27', '2027-01-05'], // DD-MMM-YY
    ['5 January 2027', '2027-01-05'],
    ['05-JAN-2027', '2027-01-05'],
    ['05 Sept 2026', '2026-09-05'],
    ['05 Jan, 2027', '2027-01-05'],
    ['2026-04-03', '2026-04-03'], // YYYY-MM-DD
    ['2026/4/3', '2026-04-03'],
    ['  31/12/2026  ', '2026-12-31'],
  ])('reads %j as %s', (text, iso) => {
    expect(parseImportDate(text)).toBe(iso);
  });

  it('takes a missing year from the statement period', () => {
    expect(parseImportDate('05 Jan', { fallbackYear: 2027 })).toBe('2027-01-05');
    expect(() => parseImportDate('05 Jan')).toThrow(/no year/);
  });

  it('never applies MM/DD to ISO or named-month dates', () => {
    expect(parseImportDate('2026-04-03', { dayFirst: false })).toBe('2026-04-03');
    expect(parseImportDate('03 Apr 2026', { dayFirst: false })).toBe('2026-04-03');
  });

  it.each([
    '31/02/2026', // no 31 February
    '29/02/2026', // 2026 is not a leap year
    '13/13/2026',
    '00/01/2026',
    '05 Foo 2026',
    '05 Janxyz 2026',
    '2026-04',
    '1/2/3/4',
    '',
    '03/04/202',
  ])('rejects %j', (text) => {
    expect(() => parseImportDate(text)).toThrow(DateError);
  });

  it('rejects 13/04/2026 read as MM/DD', () => {
    expect(() => parseImportDate('13/04/2026', { dayFirst: false })).toThrow(DateError);
  });
});

describe('calendar helpers', () => {
  it('knows leap years and month lengths', () => {
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 13)).toBe(0);
  });

  it('validates and builds ISO dates', () => {
    expect(isValidDate(2026, 4, 3)).toBe(true);
    expect(isValidDate(2026, 4, 31)).toBe(false);
    expect(isValidDate(1899, 1, 1)).toBe(false);
    expect(toIsoDate(2026, 4, 3)).toBe('2026-04-03');
    expect(() => toIsoDate(2026, 2, 30)).toThrow(DateError);
  });
});
