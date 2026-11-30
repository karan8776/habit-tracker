import {
  compareLocalDates,
  eachDayOfRange,
  type LocalDate,
  startOfWeek,
  weekdayOf,
  type Weekday,
  weekRange,
} from '../dates.js';
import type { Habit } from '../designer/schemas.js';
import { type EntryFacts, type EntryStatus, isCompletion } from './schemas.js';
import { isDue, isTracked, scheduleOn, type TrackedHabit } from './schedule.js';

/*
 * Effective statuses and tracking periods (docs/03-data-model.md §5.2–5.3).
 *
 * A *period* is what the user is asked to show up for: one due day for `daily` and `specificDays`
 * schedules, or one calendar week for `timesPerWeek`. Streaks, never-miss-twice, consistency and
 * recovery are all computed from the same list of periods, so they can never disagree.
 */

/**
 * - an entry's own status, when there is one
 * - `missed`: a build habit's due day that is over with no entry
 * - `unlogged`: a break habit's due day that is over with no entry (neutral: "log yesterday?")
 * - `pending`: today (or a week still running) without a result yet. Never a miss
 */
export type EffectiveStatus = EntryStatus | 'unlogged' | 'pending';

export interface TrackingOptions {
  /** The device's local date. Today and later are never misses. */
  today: LocalDate;
  /** For `timesPerWeek` habits: which day weeks start on (the user's setting). Default Monday. */
  weekStartsOn?: Weekday;
}

export interface TrackingPeriod {
  kind: 'day' | 'week';
  /** The day, or the first day of the calendar week. */
  start: LocalDate;
  /** The day, or the last day of the calendar week. */
  end: LocalDate;
  /** The days that count: the due day, or the week's eligible days (started, not paused). */
  days: LocalDate[];
  /** Completions needed: 1 for a day; for a week, `times` pro-rated to its eligible days. */
  target: number;
  /** `done` + `minimum` entries on `days`. */
  completions: number;
  /** `done` entries on `days`. */
  full: number;
  status: EffectiveStatus;
}

const before = (a: LocalDate, b: LocalDate) => compareLocalDates(a, b) < 0;
const latest = (a: LocalDate, b: LocalDate) => (before(a, b) ? b : a);

/** Completed periods extend a streak; `missed` breaks it; anything else is passed over. */
export const isSettled = (status: EffectiveStatus): status is 'done' | 'minimum' | 'missed' =>
  isCompletion(status) || status === 'missed';

/** The effective status of one due day (§5.2). */
export function effectiveStatus(
  habit: Pick<Habit, 'kind'>,
  entry: Pick<EntryFacts, 'status'> | undefined,
  date: LocalDate,
  today: LocalDate,
): EffectiveStatus {
  if (entry) return entry.status;
  if (!before(date, today)) return 'pending';
  return habit.kind === 'build' ? 'missed' : 'unlogged';
}

/** The habit's entries by date (entries of other habits are ignored). */
export function entriesByDate<T extends EntryFacts>(
  habit: Pick<Habit, 'id'>,
  entries: readonly T[],
): Map<LocalDate, T> {
  const byDate = new Map<LocalDate, T>();
  for (const entry of entries) if (entry.habitId === habit.id) byDate.set(entry.date, entry);
  return byDate;
}

/**
 * A `timesPerWeek` target for a week with fewer eligible days (started mid-week, paused, or some
 * days skipped): pro-rated and rounded up, so a 3×/week habit started on Saturday needs 1, not 3.
 */
export function weekTarget(times: number, eligibleDays: number): number {
  if (eligibleDays <= 0) return 0;
  return Math.min(eligibleDays, Math.ceil((times * eligibleDays) / 7));
}

function dayPeriod(
  habit: TrackedHabit,
  entry: EntryFacts | undefined,
  date: LocalDate,
  today: LocalDate,
): TrackingPeriod {
  return {
    kind: 'day',
    start: date,
    end: date,
    days: [date],
    target: 1,
    completions: isCompletion(entry?.status) ? 1 : 0,
    full: entry?.status === 'done' ? 1 : 0,
    status: effectiveStatus(habit, entry, date, today),
  };
}

function weekPeriod(
  habit: TrackedHabit,
  byDate: ReadonlyMap<LocalDate, EntryFacts>,
  weekStart: LocalDate,
  today: LocalDate,
  weekStartsOn: Weekday,
): TrackingPeriod {
  const { start, end } = weekRange(weekStart, weekStartsOn);
  // The whole week, even past `to`: a running week's target doesn't shrink before it ends.
  const days = eachDayOfRange({ start, end }).filter(
    (date) => isTracked(habit, date) && scheduleOn(habit, date).type === 'timesPerWeek',
  );
  const entries = days.flatMap((date) => byDate.get(date) ?? []);
  const count = (status: EntryStatus) => entries.filter((e) => e.status === status).length;
  const full = count('done');
  const completions = full + count('minimum');

  const lastDay = days.at(-1)!;
  const schedule = scheduleOn(habit, lastDay);
  const times = schedule.type === 'timesPerWeek' ? schedule.times : 7;
  // Skipped days (sick, travel) lower the week's target the same way a pause does.
  const target = weekTarget(times, days.length - count('skipped'));

  let status: EffectiveStatus;
  if (target === 0) status = 'skipped';
  else if (full >= target) status = 'done';
  else if (completions >= target) status = 'minimum';
  else if (!before(lastDay, today)) status = 'pending';
  else if (habit.kind === 'build') status = 'missed';
  // A break habit's unlogged days are neutral: the week is a miss only if a slip was logged.
  else status = count('missed') > 0 ? 'missed' : 'unlogged';

  return { kind: 'week', start, end, days, target, completions, full, status };
}

/**
 * The habit's tracking periods from `from` (default: its start date) to `to` (default: today),
 * oldest first. Each schedule applies to the days it was active (`scheduleHistory`), and paused or
 * archived days are left out, so they are never due.
 */
export function trackingPeriods(
  habit: TrackedHabit,
  entries: readonly EntryFacts[],
  { today, weekStartsOn = 1, from, to }: TrackingOptions & { from?: LocalDate; to?: LocalDate },
): TrackingPeriod[] {
  const byDate = entriesByDate(habit, entries);
  const start = latest(from ?? habit.startDate, habit.startDate);
  const periods: TrackingPeriod[] = [];
  const weeks = new Set<LocalDate>();

  for (const date of eachDayOfRange({ start, end: to ?? today })) {
    if (!isTracked(habit, date)) continue;
    const schedule = scheduleOn(habit, date);
    if (schedule.type === 'timesPerWeek') {
      const weekStart = startOfWeek(date, weekStartsOn);
      if (weeks.has(weekStart)) continue;
      weeks.add(weekStart);
      periods.push(weekPeriod(habit, byDate, weekStart, today, weekStartsOn));
    } else if (schedule.type === 'daily' || schedule.days.includes(weekdayOf(date))) {
      periods.push(dayPeriod(habit, byDate.get(date), date, today));
    }
  }
  return periods.sort((a, b) => compareLocalDates(a.days[0]!, b.days[0]!));
}

/** The period `date` belongs to (the due day, or its week), if the habit is due that day. */
export function periodOn(
  habit: TrackedHabit,
  entries: readonly EntryFacts[],
  date: LocalDate,
  options: TrackingOptions,
): TrackingPeriod | undefined {
  if (!isDue(habit, date)) return undefined;
  return trackingPeriods(habit, entries, { ...options, from: date, to: date })[0];
}

/**
 * How one calendar day looks on the heatmap:
 * - `not-due`: before the start, paused, or not a scheduled day · `future`: not yet
 * - `open`: a `timesPerWeek` day without an entry (the week, not the day, is the unit)
 * - otherwise the day's effective status
 */
export type DayStatus = EffectiveStatus | 'open' | 'not-due' | 'future';

export function dayStatus(
  habit: TrackedHabit,
  entries: readonly EntryFacts[],
  date: LocalDate,
  today: LocalDate,
): DayStatus {
  return dayStatusFrom(habit, entriesByDate(habit, entries), date, today);
}

/** `dayStatus` from the habit's entries by date (`entriesByDate`), to look at many days at once. */
export function dayStatusFrom(
  habit: TrackedHabit,
  byDate: ReadonlyMap<LocalDate, EntryFacts>,
  date: LocalDate,
  today: LocalDate,
): DayStatus {
  if (!isDue(habit, date)) return 'not-due';
  if (before(today, date)) return 'future';
  const entry = byDate.get(date);
  if (!entry && scheduleOn(habit, date).type === 'timesPerWeek') {
    return date === today ? 'pending' : 'open';
  }
  return effectiveStatus(habit, entry, date, today);
}
