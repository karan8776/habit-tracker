import { type DayOverview, type DayPart, dayPartOf } from '@habit/shared';
import { formatDay } from '../../lib/format';

/* What Today's header and sections say. Pure, so every message is tested. */

/** The section headings, by the intention's time. */
export const DAY_PART_LABELS: Record<DayPart, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
  anytime: 'Anytime',
};

const HELLO: Record<Exclude<DayPart, 'anytime'>, string> = {
  morning: 'Good morning',
  afternoon: 'Good afternoon',
  evening: 'Good evening',
};

/** "Good morning, Demo", by the device's clock, with the same boundaries as Today's sections. */
export function greeting(now: Date, name: string | null | undefined): string {
  const time = [now.getHours(), now.getMinutes()]
    .map((part) => String(part).padStart(2, '0'))
    .join(':');
  const hello = HELLO[dayPartOf(time) as Exclude<DayPart, 'anytime'>];
  const trimmed = name?.trim();
  return trimmed ? `${hello}, ${trimmed}` : hello;
}

/** The header's line: "2 of 5 done today", or "All 5 done today" once they all are. */
export function progressText({ completed, due }: { completed: number; due: number }): string {
  return completed === due && due > 0
    ? `All ${due} done today`
    : `${completed} of ${due} done today`;
}

/** A day of the week strip, for screen readers: "Monday: 2 of 3 done", "Friday: to come". */
export function weekDayLabel(day: DayOverview, locale?: string): string {
  const name = formatDay(day.date, { weekday: 'long' }, locale);
  if (day.future) return `${name}: to come`;
  if (day.due === 0) return `${name}: nothing due`;
  return `${name}: ${day.completed} of ${day.due} done`;
}
