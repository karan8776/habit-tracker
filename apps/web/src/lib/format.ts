import { differenceInDays, type LocalDate, localDateToUtcMidnight } from '@habit/shared';

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 60 * 60],
  ['month', 30 * 24 * 60 * 60],
  ['week', 7 * 24 * 60 * 60],
  ['day', 24 * 60 * 60],
  ['hour', 60 * 60],
  ['minute', 60],
];

/** "just now", "5 minutes ago", "2 hours ago", "yesterday"… for a past ISO timestamp. */
export function formatTimeAgo(iso: string, now = new Date(), locale?: string): string {
  const seconds = Math.round((now.getTime() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'just now';
  const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  for (const [unit, size] of UNITS) {
    if (seconds >= size) return format.format(-Math.floor(seconds / size), unit);
  }
  return 'just now';
}

/** "28 Nov 2026" */
export function formatDate(iso: string, locale?: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

/** Weekday names, index 0 = Sunday (same numbering as the API). */
export function weekdayNames(locale?: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' });
  // 2026-11-29 is a Sunday.
  return Array.from({ length: 7 }, (_, day) => format.format(Date.UTC(2026, 10, 29 + day)));
}

/** A calendar day (`YYYY-MM-DD`), formatted: "Sunday, 29 November" by default. */
export function formatDay(
  date: LocalDate,
  options: Intl.DateTimeFormatOptions = { weekday: 'long', day: 'numeric', month: 'long' },
  locale?: string,
): string {
  // The day as UTC midnight, formatted in UTC: no time zone can move it to another day.
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }).format(
    localDateToUtcMidnight(date),
  );
}

/** "today", "yesterday", "on Monday" (this past week) or "on 3 Nov". */
export function relativeDay(date: LocalDate, today: LocalDate, locale?: string): string {
  const days = differenceInDays(today, date);
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days > 1 && days < 7) return `on ${formatDay(date, { weekday: 'long' }, locale)}`;
  return `on ${formatDay(date, { day: 'numeric', month: 'short' }, locale)}`;
}
