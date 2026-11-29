import type { LocalDate } from '../dates.js';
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
  const { today } = options;
  if (habit.status !== 'active' || !isDue(habit, today)) return false;
  if (scheduleOn(habit, today).type !== 'timesPerWeek') return true;
  if (entries.some((e) => e.habitId === habit.id && e.date === today)) return true;
  // No entry today, so every completion this week was on an earlier day.
  return !weekProgress(habit, entries, today, options)?.reached;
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
