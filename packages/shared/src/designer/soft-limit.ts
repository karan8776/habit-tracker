import { addDays, compareLocalDates, type LocalDate } from '../dates.js';
import type { Habit } from './schemas.js';

/**
 * Soft guidance (docs/modules/01-habit-designer.md §4 rule 9): at most 3 new habits at a time.
 * Never a block, only a gentle warning.
 */
export const NEW_HABIT_LIMIT = 3;
/** A habit is "new" for its first two weeks, counted from its start date. */
export const NEW_HABIT_DAYS = 14;

/**
 * The active habits still in their first two weeks on `today`: started within the last
 * {@link NEW_HABIT_DAYS} days, or starting later. Paused and archived habits aren't asking
 * anything of the user, so they don't count.
 */
export function newHabits<T extends Pick<Habit, 'status' | 'startDate'>>(
  habits: readonly T[],
  today: LocalDate,
): T[] {
  const firstDay = addDays(today, -(NEW_HABIT_DAYS - 1));
  return habits.filter(
    (habit) => habit.status === 'active' && compareLocalDates(habit.startDate, firstDay) >= 0,
  );
}

/** Would one more new habit be more than {@link NEW_HABIT_LIMIT} at once? */
export const exceedsNewHabitLimit = (
  habits: readonly Pick<Habit, 'status' | 'startDate'>[],
  today: LocalDate,
): boolean => newHabits(habits, today).length >= NEW_HABIT_LIMIT;
