import { compareLocalDates, type LocalDate } from '../dates.js';
import type { Measure, RuleIssue } from '../designer/schemas.js';
import { measureOn, type MeasuredHabit } from './schedule.js';
import { type EntryInput, isCompletion } from './schemas.js';

/*
 * The rules of one check-in (docs/modules/02-tracker.md §3.2 and §4). The API applies them to every
 * `PUT /habits/:habitId/entries/:date`, and the web app to its optimistic update, so both agree.
 */

/** The target of a count or duration measure; undefined for a yes / no check. */
export function measureTarget(measure: Measure): number | undefined {
  if (measure.type === 'count') return measure.target;
  if (measure.type === 'duration') return measure.targetMinutes;
  return undefined;
}

/**
 * "Logging a value ≥ target means done. A value below target means minimum if it is > 0."
 * Undefined for 0 (nothing was done) and for check habits (they have no value).
 */
export function statusForValue(measure: Measure, value: number): 'done' | 'minimum' | undefined {
  const target = measureTarget(measure);
  if (target === undefined || !(value > 0)) return undefined;
  return value >= target ? 'done' : 'minimum';
}

export const CHECK_IN_BEFORE_START = 'This day is before the habit started';
export const CHECK_IN_IN_FUTURE = 'Future days can’t be logged yet';
export const BREAK_HAS_NO_MINIMUM = 'Break habits are logged as clean (done) or slipped (missed)';
export const CHECK_HAS_NO_VALUE = 'This habit is a yes / no check: there is no number to log';
export const VALUE_MUST_BE_POSITIVE = 'Log more than 0, or skip the day';

/**
 * Rules that need the habit (the request's shape is checked by `EntryInputSchema`).
 * Pass `today` (the device's date) to also refuse future days; the API checks those separately,
 * because the device's "today" can be up to a day ahead of the server's.
 */
export function checkInIssues(
  habit: MeasuredHabit,
  date: LocalDate,
  input: Pick<EntryInput, 'status' | 'value'>,
  today?: LocalDate,
): RuleIssue[] {
  const issues: RuleIssue[] = [];
  if (compareLocalDates(date, habit.startDate) < 0) {
    issues.push({ path: ['date'], message: CHECK_IN_BEFORE_START });
  } else if (today !== undefined && compareLocalDates(date, today) > 0) {
    issues.push({ path: ['date'], message: CHECK_IN_IN_FUTURE });
  }
  if (habit.kind === 'break' && input.status === 'minimum') {
    issues.push({ path: ['status'], message: BREAK_HAS_NO_MINIMUM });
  }
  if (input.value !== null && isCompletion(input.status)) {
    const measure = measureOn(habit, date);
    if (measure.type === 'check') {
      issues.push({ path: ['value'], message: CHECK_HAS_NO_VALUE });
    } else if (statusForValue(measure, input.value) === undefined) {
      issues.push({ path: ['value'], message: VALUE_MUST_BE_POSITIVE });
    }
  }
  return issues;
}

/**
 * The check-in as it is stored: for count and duration habits a logged value decides between
 * `done` and `minimum`, against the target that applied on that day (`levelHistory`), so raising
 * the target later never rewrites past days. Call after `checkInIssues` found nothing.
 */
export function normalizedCheckIn<T extends Pick<EntryInput, 'status' | 'value'>>(
  habit: MeasuredHabit,
  date: LocalDate,
  input: T,
): T {
  if (input.value === null || !isCompletion(input.status)) return input;
  const status = statusForValue(measureOn(habit, date), input.value);
  return status === undefined || status === input.status ? input : { ...input, status };
}
