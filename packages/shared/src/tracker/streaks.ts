import type { LocalDate } from '../dates.js';
import { isCompletion, type EntryFacts } from './schemas.js';
import { type TrackingOptions, type TrackingPeriod, trackingPeriods } from './periods.js';
import { scheduleOn, type TrackedHabit } from './schedule.js';

/*
 * Streaks and never miss twice (docs/03-data-model.md §5.3–5.4).
 * Streaks are shown, but they are not the headline metric (Goodhart's Law): consistency and
 * recovery rate are (see stats.ts).
 */

/** What a streak counts: due days, or weeks for `timesPerWeek` habits. */
export function streakUnit(
  habit: Pick<TrackedHabit, 'schedule' | 'scheduleHistory'>,
  date: LocalDate,
): 'day' | 'week' {
  return scheduleOn(habit, date).type === 'timesPerWeek' ? 'week' : 'day';
}

/**
 * Consecutive completed periods, walking back from the latest one. Neutral periods (skipped,
 * unlogged) are passed over, and so is today (or the running week) until it is completed.
 */
export function streakFromPeriods(periods: readonly TrackingPeriod[]): number {
  let streak = 0;
  for (let i = periods.length - 1; i >= 0; i--) {
    const { status } = periods[i]!;
    if (status === 'missed') break;
    if (isCompletion(status)) streak++;
  }
  return streak;
}

/** The longest run of completed periods (neutral ones passed over). */
export function bestStreakFromPeriods(periods: readonly TrackingPeriod[]): number {
  let best = 0;
  let run = 0;
  for (const { status } of periods) {
    if (status === 'missed') run = 0;
    else if (isCompletion(status)) best = Math.max(best, ++run);
  }
  return best;
}

export function currentStreak(
  habit: TrackedHabit,
  entries: readonly EntryFacts[],
  options: TrackingOptions,
): number {
  return streakFromPeriods(trackingPeriods(habit, entries, options));
}

export function bestStreak(
  habit: TrackedHabit,
  entries: readonly EntryFacts[],
  options: TrackingOptions,
): number {
  return bestStreakFromPeriods(trackingPeriods(habit, entries, options));
}

/**
 * - `on-track`: the last period was a completion, or there is no history
 * - `missed-once`: the last period was missed, the one before it wasn't ("never miss twice")
 * - `missed-twice`: two or more in a row ("restart small")
 */
export type NeverMissTwiceState = 'on-track' | 'missed-once' | 'missed-twice';

export interface NeverMissTwice {
  state: NeverMissTwiceState;
  /** Missed periods in a row, most recent first (0 when on track). */
  missedInRow: number;
  /** The most recent missed period, to name it ("yesterday", "last week"). */
  lastMissed?: Pick<TrackingPeriod, 'kind' | 'start' | 'end' | 'days'>;
}

const ON_TRACK: NeverMissTwice = { state: 'on-track', missedInRow: 0 };

export function neverMissTwiceFromPeriods(
  periods: readonly TrackingPeriod[],
  todayEntry?: Pick<EntryFacts, 'status'>,
): NeverMissTwice {
  // Showing up today resets it straight away (also for a week that isn't complete yet).
  if (isCompletion(todayEntry?.status)) return ON_TRACK;
  let missedInRow = 0;
  let lastMissed: TrackingPeriod | undefined;
  for (let i = periods.length - 1; i >= 0; i--) {
    const period = periods[i]!;
    if (isCompletion(period.status)) break;
    if (period.status !== 'missed') continue; // neutral, or still running
    missedInRow++;
    lastMissed ??= period;
  }
  if (!lastMissed) return ON_TRACK;
  const { kind, start, end, days } = lastMissed;
  return {
    state: missedInRow === 1 ? 'missed-once' : 'missed-twice',
    missedInRow,
    lastMissed: { kind, start, end, days },
  };
}

/** The never-miss-twice state (§5.4), looking at the most recent finished periods. */
export function neverMissTwiceState(
  habit: TrackedHabit,
  entries: readonly EntryFacts[],
  options: TrackingOptions,
): NeverMissTwice {
  const todayEntry = entries.find((e) => e.habitId === habit.id && e.date === options.today);
  return neverMissTwiceFromPeriods(trackingPeriods(habit, entries, options), todayEntry);
}
