import { describe, expect, it } from 'vitest';
import {
  addDays,
  compareLocalDates,
  differenceInDays,
  eachDayOfRange,
  isLocalDate,
  isValidTimeZone,
  LocalDateSchema,
  startOfWeek,
  TimeZoneSchema,
  toLocalDate,
  weekdayOf,
  weekRange,
} from './dates.js';

describe('isLocalDate', () => {
  it.each(['2026-11-28', '2028-02-29', '0999-01-01', '9999-12-31'])('accepts %s', (value) => {
    expect(isLocalDate(value)).toBe(true);
  });

  it.each([
    '2026-02-29', // 2026 is not a leap year
    '2026-02-30',
    '2026-13-01',
    '2026-00-10',
    '2026-11-31',
    '2026-1-05',
    '26-11-28',
    '2026/11/28',
    '2026-11-28T00:00:00Z',
    '',
  ])('rejects %s', (value) => {
    expect(isLocalDate(value)).toBe(false);
  });
});

describe('toLocalDate', () => {
  const instant = new Date('2026-11-28T20:00:00Z');

  it('uses the given time zone, not UTC', () => {
    expect(toLocalDate(instant, 'UTC')).toBe('2026-11-28');
    expect(toLocalDate(instant, 'Asia/Kolkata')).toBe('2026-11-29'); // 01:30 next day (UTC+5:30)
    expect(toLocalDate(instant, 'America/Los_Angeles')).toBe('2026-11-28'); // 12:00
    expect(toLocalDate(instant, 'Pacific/Kiritimati')).toBe('2026-11-29'); // UTC+14
  });

  it('handles the US daylight-saving switch (New York, 8 March 2026)', () => {
    // Before the switch the offset is UTC-5, after it UTC-4.
    expect(toLocalDate(new Date('2026-03-08T04:59:00Z'), 'America/New_York')).toBe('2026-03-07');
    expect(toLocalDate(new Date('2026-03-08T05:00:00Z'), 'America/New_York')).toBe('2026-03-08');
    expect(toLocalDate(new Date('2026-03-09T03:59:00Z'), 'America/New_York')).toBe('2026-03-08');
    expect(toLocalDate(new Date('2026-03-09T04:00:00Z'), 'America/New_York')).toBe('2026-03-09');
  });

  it('defaults to the runtime time zone', () => {
    const now = new Date();
    expect(toLocalDate(now)).toBe(
      toLocalDate(now, Intl.DateTimeFormat().resolvedOptions().timeZone),
    );
  });

  it('throws for an unknown time zone', () => {
    expect(() => toLocalDate(instant, 'Mars/Olympus_Mons')).toThrow(RangeError);
  });
});

describe('addDays', () => {
  it.each([
    ['2026-11-28', 1, '2026-11-29'],
    ['2026-11-30', 1, '2026-12-01'], // month boundary
    ['2026-12-31', 1, '2027-01-01'], // year boundary
    ['2026-02-28', 1, '2026-03-01'], // non-leap February
    ['2028-02-28', 1, '2028-02-29'], // leap day
    ['2026-03-01', -1, '2026-02-28'],
    ['2026-03-08', 1, '2026-03-09'], // US DST switch day has no effect on calendar maths
    ['2026-11-28', 0, '2026-11-28'],
    ['2026-11-28', 365, '2027-11-28'],
  ])('%s %s %d day(s) = %s', (date, days, expected) => {
    expect(addDays(date, days)).toBe(expected);
  });

  it('rejects fractional days and invalid dates', () => {
    expect(() => addDays('2026-11-28', 1.5)).toThrow(RangeError);
    expect(() => addDays('2026-02-30', 1)).toThrow(RangeError);
  });
});

describe('differenceInDays / compareLocalDates', () => {
  it('counts whole days in both directions', () => {
    expect(differenceInDays('2026-12-01', '2026-11-28')).toBe(3);
    expect(differenceInDays('2026-11-28', '2026-12-01')).toBe(-3);
    expect(differenceInDays('2029-01-01', '2028-01-01')).toBe(366); // 2028 is a leap year
  });

  it('orders dates', () => {
    expect(compareLocalDates('2026-11-28', '2026-11-29')).toBe(-1);
    expect(compareLocalDates('2026-11-28', '2026-11-28')).toBe(0);
    expect(compareLocalDates('2027-01-01', '2026-12-31')).toBe(1);
    expect(['2026-12-01', '2026-01-15', '2026-11-28'].sort(compareLocalDates)).toEqual([
      '2026-01-15',
      '2026-11-28',
      '2026-12-01',
    ]);
  });
});

describe('weeks', () => {
  it('knows the day of the week', () => {
    expect(weekdayOf('2026-11-28')).toBe(6); // Saturday
    expect(weekdayOf('2026-11-29')).toBe(0); // Sunday
    expect(weekdayOf('2026-11-23')).toBe(1); // Monday
  });

  it('defaults to weeks starting on Monday', () => {
    expect(weekRange('2026-11-28')).toEqual({ start: '2026-11-23', end: '2026-11-29' });
    expect(weekRange('2026-11-23')).toEqual({ start: '2026-11-23', end: '2026-11-29' });
    expect(weekRange('2026-11-29')).toEqual({ start: '2026-11-23', end: '2026-11-29' });
  });

  it('supports weeks starting on Sunday', () => {
    expect(weekRange('2026-11-28', 0)).toEqual({ start: '2026-11-22', end: '2026-11-28' });
    expect(startOfWeek('2026-11-29', 0)).toBe('2026-11-29');
  });

  it('handles weeks that cross a year boundary', () => {
    expect(weekRange('2027-01-01')).toEqual({ start: '2026-12-28', end: '2027-01-03' });
  });
});

describe('eachDayOfRange', () => {
  it('lists every day inclusively, across months', () => {
    expect(eachDayOfRange({ start: '2026-02-27', end: '2026-03-02' })).toEqual([
      '2026-02-27',
      '2026-02-28',
      '2026-03-01',
      '2026-03-02',
    ]);
  });

  it('returns one day for a single-day range and none for a reversed range', () => {
    expect(eachDayOfRange({ start: '2026-11-28', end: '2026-11-28' })).toEqual(['2026-11-28']);
    expect(eachDayOfRange({ start: '2026-11-28', end: '2026-11-27' })).toEqual([]);
  });
});

describe('schemas', () => {
  it('validates LocalDate strings', () => {
    expect(LocalDateSchema.safeParse('2026-11-28').success).toBe(true);
    expect(LocalDateSchema.safeParse('2026-02-30').success).toBe(false);
    expect(LocalDateSchema.safeParse(20261128).success).toBe(false);
  });

  it('validates IANA time zones', () => {
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(TimeZoneSchema.safeParse('Europe/London').success).toBe(true);
    expect(TimeZoneSchema.safeParse('Not/AZone').success).toBe(false);
  });
});
