import { compareLocalDates, type DateRange, type LocalDate } from '../dates.js';
import type { Habit } from '../designer/schemas.js';
import {
  isSettled,
  trackingPeriods,
  type TrackingOptions,
  type TrackingPeriod,
} from '../tracker/periods.js';
import { isCompletion, type EntryFacts } from '../tracker/schemas.js';
import type { TrackedHabit } from '../tracker/schedule.js';
import { identityVotes } from '../tracker/stats.js';
import type { HabitWeekStats, IdentityWeekVotes } from './schemas.js';

/*
 * The weekly scoreboard (docs/modules/04-weekly-review.md §3 step 1, §6 `buildWeekSnapshot`).
 * It reads the very same `trackingPeriods()` the Tracker uses, so its numbers can never disagree
 * with the habit page's (docs/03-data-model.md §5.9) — the review's "due / done / minimum /
 * skipped / missed" and consistency are just that one week's periods, summarised.
 */

/** Just enough of a habit to build its week's stats. */
export type ReviewHabit = TrackedHabit & Pick<Habit, 'name' | 'identityId'>;

/** Just what the snapshot reads from a slip-up. */
export type ReviewSlipFacts = { habitId: string; date: LocalDate };

export interface WeekSnapshot {
  habitStats: HabitWeekStats[];
  identityVotes: IdentityWeekVotes[];
}

const inWeek = (date: LocalDate, week: DateRange) =>
  compareLocalDates(date, week.start) >= 0 && compareLocalDates(date, week.end) <= 0;

/** A period belongs to the week if it starts in it (a `timesPerWeek` period IS that week). */
const periodInWeek = (period: TrackingPeriod, week: DateRange) => inWeek(period.start, week);

/**
 * due / done / minimum / skipped / missed for the week. A `daily` / `specificDays` day period
 * counts as one of each; a `timesPerWeek` week period contributes its pro-rated target (so a
 * 3×/week habit's row reads "due 3", not "due 1").
 */
function weekBuckets(
  periods: readonly TrackingPeriod[],
  week: DateRange,
): Pick<HabitWeekStats, 'due' | 'done' | 'minimum' | 'skipped' | 'missed'> {
  let due = 0;
  let done = 0;
  let minimum = 0;
  let skipped = 0;
  let missed = 0;
  for (const period of periods) {
    if (!periodInWeek(period, week)) continue;
    // 'pending' (today, or a week still running) and 'unlogged' (a break habit's unfilled day)
    // aren't any of the five named buckets, so they're left out of `due` entirely, not just unmet.
    if (period.status === 'pending' || period.status === 'unlogged') continue;
    if (period.kind === 'week') {
      due += period.target;
      done += period.full;
      minimum += period.completions - period.full;
      if (period.status === 'skipped') skipped += 1;
      if (period.status === 'missed') missed += 1;
    } else {
      due += 1;
      if (period.status === 'done') done += 1;
      else if (period.status === 'minimum') minimum += 1;
      else if (period.status === 'skipped') skipped += 1;
      else if (period.status === 'missed') missed += 1;
    }
  }
  return { due, done, minimum, skipped, missed };
}

/** `completed / due` (§5.5), restricted to the week's own periods. 0, not null, when none applied. */
function weekConsistency(periods: readonly TrackingPeriod[], week: DateRange): number {
  let completed = 0;
  let due = 0;
  for (const period of periods) {
    if (!periodInWeek(period, week) || !isSettled(period.status)) continue;
    completed += Math.min(period.completions, period.target);
    due += period.target;
  }
  return due === 0 ? 0 : completed / due;
}

/**
 * Misses in the week (§5.6) followed by a completion on the next *settled* period, wherever it
 * falls (it can be the first day of the next week). `periods` must be the habit's full list, oldest
 * first, so "next" is correct for a miss near the week's end.
 */
function recoveriesInWeek(periods: readonly TrackingPeriod[], week: DateRange): number {
  let recoveries = 0;
  periods.forEach((period, index) => {
    if (period.status !== 'missed' || !periodInWeek(period, week)) return;
    const next = periods.slice(index + 1).find((candidate) => isSettled(candidate.status));
    if (next && isCompletion(next.status)) recoveries++;
  });
  return recoveries;
}

/**
 * The scoreboard for one week (§3 step 1): every habit's due/done/minimum/skipped/missed,
 * consistency and recoveries that week, slip-ups logged in it, and identity votes cast in it.
 * `options.today` should be the real current day (periods need it to tell a finished day from a
 * pending one); for a week that hasn't ended yet, only the days up to `today` are generated at all,
 * so an in-progress week's numbers are simply what happened so far (rule 2).
 */
export function buildWeekSnapshot(
  habits: readonly ReviewHabit[],
  entries: readonly EntryFacts[],
  slipUps: readonly ReviewSlipFacts[],
  week: DateRange,
  options: TrackingOptions,
): WeekSnapshot {
  const habitStats: HabitWeekStats[] = habits.map((habit) => {
    const periods = trackingPeriods(habit, entries, options);
    return {
      habitId: habit.id,
      habitName: habit.name,
      ...weekBuckets(periods, week),
      consistency: weekConsistency(periods, week),
      recoveries: recoveriesInWeek(periods, week),
      slipUps: slipUps.filter((slip) => slip.habitId === habit.id && inWeek(slip.date, week))
        .length,
    };
  });
  return { habitStats, identityVotes: identityVotes(habits, entries, { range: week }) };
}

export interface WeekComparison {
  habitId: string;
  /** This week's consistency minus last week's. Null without a comparable previous week. */
  consistencyChange: number | null;
}

/**
 * The ↑ / ↓ the scoreboard shows against last week (§3 step 1). Null when either week had nothing
 * due, so there is nothing meaningful to compare.
 */
export function compareWithPreviousWeek(
  current: readonly HabitWeekStats[],
  previous: readonly HabitWeekStats[],
): WeekComparison[] {
  return current.map((stats) => {
    const prior = previous.find((p) => p.habitId === stats.habitId);
    const comparable = prior !== undefined && prior.due > 0 && stats.due > 0;
    return {
      habitId: stats.habitId,
      consistencyChange: comparable ? stats.consistency - prior.consistency : null,
    };
  });
}
