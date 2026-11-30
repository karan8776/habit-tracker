import { z } from 'zod';

/**
 * A calendar day formatted `YYYY-MM-DD`, in the user's local calendar.
 *
 * All day-level data (check-ins, slip-ups, weeks) uses LocalDate instead of a timestamp,
 * so a check-in never "moves" to another day after a time-zone or DST change.
 * See docs/03-data-model.md §2.
 */
export type LocalDate = string;

/** 0 = Sunday … 6 = Saturday (same numbering as `Date.prototype.getDay`). */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface DateRange {
  /** First day, inclusive. */
  start: LocalDate;
  /** Last day, inclusive. */
  end: LocalDate;
}

const LOCAL_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

/** Formats a Date's UTC calendar day. Internal: used only for calendar arithmetic. */
function formatUtcDay(date: Date): LocalDate {
  return `${pad(date.getUTCFullYear(), 4)}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

/**
 * Converts a LocalDate to a Date at UTC midnight. UTC has no DST, so adding whole days
 * to it is always exact. Throws on malformed or impossible dates such as `2026-02-30`.
 */
function toUtcMidnight(date: LocalDate): Date {
  const match = LOCAL_DATE_PATTERN.exec(date);
  if (match) {
    const [, year, month, day] = match.map(Number) as [number, number, number, number];
    const utc = new Date(0);
    utc.setUTCFullYear(year, month - 1, day); // avoids Date.UTC's 2-digit-year quirk
    if (formatUtcDay(utc) === date) return utc;
  }
  throw new RangeError(`Invalid LocalDate "${date}" (expected an existing date as YYYY-MM-DD)`);
}

/**
 * For storage adapters only (a Postgres `date` column): the LocalDate as a Date at UTC midnight.
 * Never use the result for calendar maths; use the LocalDate helpers instead.
 */
export function localDateToUtcMidnight(date: LocalDate): Date {
  return toUtcMidnight(date);
}

/** For storage adapters only: the calendar day of a Date read from a `date` column (UTC midnight). */
export function utcMidnightToLocalDate(date: Date): LocalDate {
  return formatUtcDay(date);
}

/** True if `value` is an existing calendar date written as `YYYY-MM-DD`. */
export function isLocalDate(value: string): value is LocalDate {
  try {
    toUtcMidnight(value);
    return true;
  } catch {
    return false;
  }
}

/** True if `timeZone` is an IANA time zone this runtime knows, e.g. `Asia/Kolkata`. */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/**
 * The calendar day of `instant` in `timeZone`.
 * Without a time zone it uses the runtime's own zone, which is the device zone in the browser.
 */
export function toLocalDate(instant: Date = new Date(), timeZone?: string): LocalDate {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) => {
    const value = parts.find((p) => p.type === type)?.value;
    if (!value) throw new Error(`Could not format ${type} for time zone "${timeZone ?? 'local'}"`);
    return value;
  };
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/**
 * Minutes since local midnight at `instant` in `timeZone` (0 to 1439), for "is it 07:30 yet?".
 * Uses a 24-hour clock, so midnight is 0 and never 24.
 */
export function toLocalMinutes(instant: Date, timeZone?: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const part = (type: 'hour' | 'minute') => Number(parts.find((p) => p.type === type)?.value);
  return part('hour') * 60 + part('minute');
}

/** Minutes since midnight for an `HH:MM` clock time. */
export function minutesOfTime(time: string): number {
  const [hours, minutes] = time.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

/** `date` moved by a whole number of days (negative goes back). */
export function addDays(date: LocalDate, days: number): LocalDate {
  if (!Number.isInteger(days)) throw new RangeError(`days must be an integer, got ${days}`);
  return formatUtcDay(new Date(toUtcMidnight(date).getTime() + days * MS_PER_DAY));
}

/** Whole days from `earlier` to `later` (negative if `later` is before `earlier`). */
export function differenceInDays(later: LocalDate, earlier: LocalDate): number {
  return Math.round(
    (toUtcMidnight(later).getTime() - toUtcMidnight(earlier).getTime()) / MS_PER_DAY,
  );
}

/** -1, 0 or 1. Suitable for `Array.prototype.sort`. */
export function compareLocalDates(a: LocalDate, b: LocalDate): -1 | 0 | 1 {
  toUtcMidnight(a);
  toUtcMidnight(b);
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Day of the week: 0 = Sunday … 6 = Saturday. */
export function weekdayOf(date: LocalDate): Weekday {
  return toUtcMidnight(date).getUTCDay() as Weekday;
}

/** The first day of the week containing `date`. */
export function startOfWeek(date: LocalDate, weekStartsOn: Weekday = 1): LocalDate {
  const offset = (weekdayOf(date) - weekStartsOn + 7) % 7;
  return addDays(date, -offset);
}

/** The 7-day week (inclusive) containing `date`. Weeks start on Monday by default. */
export function weekRange(date: LocalDate, weekStartsOn: Weekday = 1): DateRange {
  const start = startOfWeek(date, weekStartsOn);
  return { start, end: addDays(start, 6) };
}

/** Every day from `start` to `end`, inclusive. Empty if `end` is before `start`. */
export function eachDayOfRange({ start, end }: DateRange): LocalDate[] {
  const total = differenceInDays(end, start);
  return Array.from({ length: Math.max(total + 1, 0) }, (_, i) => addDays(start, i));
}

/* ---------- Zod schemas (used by both API validation and web forms) ---------- */

export const LocalDateSchema = z
  .string()
  .refine(isLocalDate, { message: 'Expected an existing date in YYYY-MM-DD format' });

export const TimeZoneSchema = z
  .string()
  .refine(isValidTimeZone, { message: 'Expected an IANA time zone such as "Asia/Kolkata"' });

export const WeekdaySchema = z.union(
  [0, 1, 2, 3, 4, 5, 6].map((d) => z.literal(d as Weekday)),
  { error: 'Expected a weekday from 0 (Sunday) to 6 (Saturday)' },
);
