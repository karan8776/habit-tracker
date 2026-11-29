import {
  compareLocalDates,
  type DateRange,
  eachDayOfRange,
  type LocalDate,
  weekdayOf,
} from '../dates.js';
import type { Habit, Measure, Schedule } from '../designer/schemas.js';

/*
 * When is a habit due? (docs/03-data-model.md §5.1). Pure functions over LocalDate strings, so a
 * DST change or a time-zone move can never shift a day: every calendar day is one step.
 */

/** Just what the tracker's rules read from a habit. */
export type TrackedHabit = Pick<
  Habit,
  'id' | 'kind' | 'startDate' | 'schedule' | 'scheduleHistory' | 'pausePeriods'
>;

/** A tracked habit plus what's needed to read logged values (count / duration targets). */
export type MeasuredHabit = TrackedHabit & Pick<Habit, 'measure' | 'levelHistory'>;

const onOrBefore = (a: LocalDate, b: LocalDate) => compareLocalDates(a, b) <= 0;

/**
 * The schedule that applied on `date`: the latest `scheduleHistory` entry starting on or before it
 * (rule 8: a schedule change applies from its day on, so past due days never change).
 */
export function scheduleOn(habit: Pick<Habit, 'schedule' | 'scheduleHistory'>, date: LocalDate) {
  let schedule: Schedule | undefined;
  for (const change of habit.scheduleHistory) {
    if (onOrBefore(change.from, date)) schedule = change.schedule;
  }
  // Before the first entry (only possible before the start date): the first schedule.
  return schedule ?? habit.scheduleHistory[0]?.schedule ?? habit.schedule;
}

/** The measure (target) that applied on `date`, from `levelHistory`. */
export function measureOn(habit: Pick<Habit, 'measure' | 'levelHistory'>, date: LocalDate) {
  let measure: Measure | undefined;
  for (const change of habit.levelHistory) {
    if (onOrBefore(change.date, date)) measure = change.measure;
  }
  return measure ?? habit.levelHistory[0]?.measure ?? habit.measure;
}

/** True if `date` is in a pause period (inclusive; an open period runs on forever). */
export function isPaused(habit: Pick<Habit, 'pausePeriods'>, date: LocalDate): boolean {
  return habit.pausePeriods.some(
    (period) =>
      onOrBefore(period.from, date) && (period.to === undefined || onOrBefore(date, period.to)),
  );
}

/** True if the habit is tracked on `date` at all: started, and not paused (or archived) then. */
export function isTracked(habit: Pick<Habit, 'startDate' | 'pausePeriods'>, date: LocalDate) {
  return onOrBefore(habit.startDate, date) && !isPaused(habit, date);
}

/**
 * Is the habit due on `date`? (§5.1)
 * - Not before the start date, and not in a pause period. Archiving opens a pause period too, so an
 *   archived habit's past days keep their meaning and the archived weeks are never misses.
 * - The schedule that applied that day decides: `daily` → yes, `specificDays` → if the weekday is
 *   listed, `timesPerWeek` → every day is *eligible* (success is counted per week, §5.3).
 */
export function isDue(habit: TrackedHabit, date: LocalDate): boolean {
  if (!isTracked(habit, date)) return false;
  const schedule = scheduleOn(habit, date);
  return schedule.type !== 'specificDays' || schedule.days.includes(weekdayOf(date));
}

/** Every day in the range (inclusive) on which the habit is due, oldest first. */
export function dueDatesInRange(habit: TrackedHabit, range: DateRange): LocalDate[] {
  return eachDayOfRange(range).filter((date) => isDue(habit, date));
}
