import { compareLocalDates, eachDayOfRange, type LocalDate, weekRange } from '../dates.js';
import type { Habit } from '../designer/schemas.js';
import { isCompletion, type EntryFacts } from './schemas.js';
import { type TrackingOptions } from './periods.js';
import { isDue, scheduleOn, type TrackedHabit } from './schedule.js';
import { weekProgress } from './stats.js';

/* The Today view (docs/modules/02-tracker.md §3.1). */

type TodayHabit = TrackedHabit & Pick<Habit, 'status' | 'sortOrder' | 'createdAt' | 'design'>;

/** The intention's time (`HH:MM`), which orders Today. Habits without one go last. */
const timeOf = (habit: Pick<Habit, 'design'>) => habit.design.obvious.implementationIntention?.time;

/** Today's order: by the time in the implementation intention, then the user's own order. */
export function compareForToday(a: TodayHabit, b: TodayHabit): number {
  const [timeA, timeB] = [timeOf(a), timeOf(b)];
  if (timeA !== timeB) {
    if (timeA === undefined) return 1;
    if (timeB === undefined) return -1;
    return timeA.localeCompare(timeB);
  }
  return a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt);
}

/**
 * Should the habit be on Today? Active and due today. A `timesPerWeek` habit stays until the week's
 * target is met; once met on an earlier day it leaves, but it stays on the day it was met (so the
 * check-in can still be undone).
 */
export function isOnToday(
  habit: TodayHabit,
  entries: readonly EntryFacts[],
  options: TrackingOptions,
): boolean {
  return isOnDay(habit, entries, options.today, options);
}

/**
 * Was the habit on Today on `date` (today or a past day), by the same rules as `isOnToday`? A
 * habit paused or archived since then was still due before its pause began (its pause periods say
 * so); a `timesPerWeek` habit counts only the week's completions before that day.
 */
export function isOnDay(
  habit: TodayHabit,
  entries: readonly EntryFacts[],
  date: LocalDate,
  options: TrackingOptions,
): boolean {
  if (!isDue(habit, date)) return false;
  if (date === options.today && habit.status !== 'active') return false;
  if (scheduleOn(habit, date).type !== 'timesPerWeek') return true;
  const own = entries.filter((e) => e.habitId === habit.id);
  if (own.some((e) => e.date === date)) return true;
  const earlier = own.filter((e) => compareLocalDates(e.date, date) < 0);
  return !weekProgress(habit, earlier, date, options)?.reached;
}

/** The habits due today, in Today's order. */
export function habitsForToday<T extends TodayHabit>(
  habits: readonly T[],
  entries: readonly EntryFacts[],
  options: TrackingOptions,
): T[] {
  return habits.filter((habit) => isOnToday(habit, entries, options)).sort(compareForToday);
}

/**
 * The header's "3 / 5": completed today out of today's habits. A skipped habit is neutral, so it
 * leaves the count.
 */
export function dayProgress(
  habits: readonly Pick<Habit, 'id'>[],
  entries: readonly EntryFacts[],
  today: LocalDate,
): { completed: number; due: number } {
  let completed = 0;
  let due = 0;
  for (const habit of habits) {
    const entry = entries.find((e) => e.habitId === habit.id && e.date === today);
    if (entry?.status === 'skipped') continue;
    due++;
    if (isCompletion(entry?.status)) completed++;
  }
  return { completed, due };
}

/** One day of the week strip on Today: how much of that day's Today was completed. */
export interface DayOverview {
  date: LocalDate;
  /** After today: nothing to show yet (`completed` and `due` are 0). */
  future: boolean;
  completed: number;
  /** The day's habits, without skipped ones (as `dayProgress`). 0: nothing was due. */
  due: number;
}

/**
 * The calendar week of `today` (from the user's first weekday), day by day, for Today's week
 * strip: each past day and today as `dayProgress` of the habits that were on Today that day.
 */
export function weekOverview(
  habits: readonly TodayHabit[],
  entries: readonly EntryFacts[],
  options: TrackingOptions,
): DayOverview[] {
  const { today, weekStartsOn = 1 } = options;
  return eachDayOfRange(weekRange(today, weekStartsOn)).map((date) => {
    if (compareLocalDates(date, today) > 0) return { date, future: true, completed: 0, due: 0 };
    const onDay = habits.filter((habit) => isOnDay(habit, entries, date, options));
    return { date, future: false, ...dayProgress(onDay, entries, date) };
  });
}

/** Today's sections, in order: by the intention's time, then the habits with no time. */
export const DAY_PARTS = ['morning', 'afternoon', 'evening', 'anytime'] as const;
export type DayPart = (typeof DAY_PARTS)[number];

/** Morning before 12:00, afternoon before 17:00, evening after. No time (`HH:MM`): anytime. */
export function dayPartOf(time: string | undefined): DayPart {
  if (time === undefined) return 'anytime';
  if (time < '12:00') return 'morning';
  if (time < '17:00') return 'afternoon';
  return 'evening';
}

export interface TodaySection<T> {
  part: DayPart;
  habits: T[];
}

/**
 * Today's habits in sections by the time of their implementation intention (Morning, Afternoon,
 * Evening, Anytime), each still in Today's order. Empty sections are left out.
 */
export function todaySections<T extends TodayHabit>(habits: readonly T[]): TodaySection<T>[] {
  const sorted = [...habits].sort(compareForToday);
  return DAY_PARTS.map((part) => ({
    part,
    habits: sorted.filter((habit) => dayPartOf(timeOf(habit)) === part),
  })).filter((section) => section.habits.length > 0);
}
