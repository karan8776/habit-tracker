import { addDays, compareLocalDates, type DateRange, type LocalDate } from '../dates.js';
import type { Habit } from '../designer/schemas.js';
import { isCompletion, type EntryFacts } from './schemas.js';
import {
  type DayStatus,
  dayStatusFrom,
  entriesByDate,
  isSettled,
  type TrackingOptions,
  type TrackingPeriod,
  trackingPeriods,
} from './periods.js';
import { scheduleOn, type TrackedHabit } from './schedule.js';
import {
  bestStreakFromPeriods,
  type NeverMissTwice,
  neverMissTwiceFromPeriods,
  streakFromPeriods,
  streakUnit,
} from './streaks.js';

/*
 * Consistency, recovery rate and identity votes (docs/03-data-model.md §5.5–5.7): the headline
 * metrics, because one bad day shouldn't feel like starting over.
 */

/** A window of the last `days` days, today included. Leave `days` out for all time. */
export interface StatsWindow {
  days?: number;
}

const onOrAfter = (a: LocalDate, b: LocalDate) => compareLocalDates(a, b) >= 0;

/** Periods ending in the window (a week counts if any of its days is in it). */
function inWindow(periods: readonly TrackingPeriod[], today: LocalDate, days?: number) {
  if (days === undefined) return periods;
  const first = addDays(today, -(days - 1));
  return periods.filter((period) => onOrAfter(period.days.at(-1)!, first));
}

export interface Consistency {
  /** completed / due, from 0 to 1. Null when nothing was due yet. */
  rate: number | null;
  /** Completions that counted (a week counts at most its target). */
  completed: number;
  /** Due days (or weekly targets), without neutral ones (skipped, unlogged) or today. */
  due: number;
  /** Of `completed`: the full version… */
  full: number;
  /** …and the 2-minute version. */
  minimum: number;
}

/**
 * `completions / (due − neutral)` over a window (§5.5). A `timesPerWeek` week counts its target as
 * due (3 for 3×/week), so a 3×/week habit done 3 times is 100%, and 2 of 3 is partial credit.
 * Today, or a week still running, counts only once it is complete.
 */
export function consistencyFromPeriods(
  periods: readonly TrackingPeriod[],
  today: LocalDate,
  { days }: StatsWindow = {},
): Consistency {
  let completed = 0;
  let due = 0;
  let full = 0;
  for (const period of inWindow(periods, today, days)) {
    if (!isSettled(period.status)) continue;
    const done = Math.min(period.completions, period.target);
    const doneFull = Math.min(period.full, done);
    completed += done;
    full += doneFull;
    due += period.target;
  }
  return {
    rate: due === 0 ? null : completed / due,
    completed,
    due,
    full,
    minimum: completed - full,
  };
}

export interface RecoveryRate {
  /** recoveries / misses, from 0 to 1. Null when there's no miss to judge. */
  rate: number | null;
  /** Missed periods in the window that have a next period to judge them by. */
  misses: number;
  /** Of those, the ones where the next due period (neutral ones passed over) was a completion. */
  recoveries: number;
}

/**
 * The "never miss twice" score (§5.6): of all misses in the window, the share where the next due
 * period was a completion. The latest miss isn't judged until its next period is settled.
 */
export function recoveryFromPeriods(
  periods: readonly TrackingPeriod[],
  today: LocalDate,
  { days }: StatsWindow = {},
): RecoveryRate {
  const settled = periods.filter((period) => isSettled(period.status));
  const first = days === undefined ? undefined : addDays(today, -(days - 1));
  let misses = 0;
  let recoveries = 0;
  settled.forEach((period, index) => {
    if (period.status !== 'missed') return;
    if (first !== undefined && !onOrAfter(period.days.at(-1)!, first)) return;
    const next = settled[index + 1];
    if (!next) return;
    misses++;
    if (isCompletion(next.status)) recoveries++;
  });
  return { rate: misses === 0 ? null : recoveries / misses, misses, recoveries };
}

export function consistency(
  habit: TrackedHabit,
  entries: readonly EntryFacts[],
  options: TrackingOptions & StatsWindow,
): Consistency {
  return consistencyFromPeriods(trackingPeriods(habit, entries, options), options.today, options);
}

export function recoveryRate(
  habit: TrackedHabit,
  entries: readonly EntryFacts[],
  options: TrackingOptions & StatsWindow,
): RecoveryRate {
  return recoveryFromPeriods(trackingPeriods(habit, entries, options), options.today, options);
}

const inRange = (date: LocalDate, range?: DateRange) =>
  !range || (onOrAfter(date, range.start) && onOrAfter(range.end, date));

/**
 * Votes a habit cast (§5.7): every completion, the 2-minute version included. For a break habit
 * every clean day (`done`) is a vote. Days before the start date don't count.
 */
export function habitVotes(
  habit: Pick<Habit, 'id' | 'startDate'>,
  entries: readonly EntryFacts[],
  range?: DateRange,
): number {
  return entries.filter(
    (entry) =>
      entry.habitId === habit.id &&
      isCompletion(entry.status) &&
      onOrAfter(entry.date, habit.startDate) &&
      inRange(entry.date, range),
  ).length;
}

export interface IdentityVotes {
  identityId: string;
  votes: number;
}

/**
 * Votes per identity: the completions of every habit linked to it (any status, archived habits'
 * history included). Identities appear in the order of their first habit.
 */
export function identityVotes(
  habits: readonly Pick<Habit, 'id' | 'identityId' | 'startDate'>[],
  entries: readonly EntryFacts[],
  { range }: { range?: DateRange } = {},
): IdentityVotes[] {
  const votes = new Map<string, number>();
  for (const habit of habits) {
    if (!habit.identityId) continue;
    votes.set(
      habit.identityId,
      (votes.get(habit.identityId) ?? 0) + habitVotes(habit, entries, range),
    );
  }
  return [...votes].map(([identityId, count]) => ({ identityId, votes: count }));
}

export interface WeekProgress {
  weekStart: LocalDate;
  weekEnd: LocalDate;
  completions: number;
  /** Pro-rated for a partial week (see `weekTarget`). */
  target: number;
  reached: boolean;
}

/** `2 / 3 this week` for a `timesPerWeek` habit. Undefined if `date` isn't such a day. */
export function weekProgress(
  habit: TrackedHabit,
  entries: readonly EntryFacts[],
  date: LocalDate,
  options: TrackingOptions,
): WeekProgress | undefined {
  if (scheduleOn(habit, date).type !== 'timesPerWeek') return undefined;
  const week = trackingPeriods(habit, entries, { ...options, from: date, to: date }).find(
    (period) => period.kind === 'week',
  );
  if (!week) return undefined;
  return {
    weekStart: week.start,
    weekEnd: week.end,
    completions: week.completions,
    target: week.target,
    reached: week.target > 0 && week.completions >= week.target,
  };
}

/** Total completions worth a small celebration (§3.3). 66 days is an average, not a deadline. */
export const COMPLETION_MILESTONES = [7, 21, 30, 66, 100] as const;
export type CompletionMilestone = (typeof COMPLETION_MILESTONES)[number];

/** The milestone crossed going from `before` to `after` completions, if any. */
export function milestoneReached(before: number, after: number): CompletionMilestone | undefined {
  return COMPLETION_MILESTONES.find((milestone) => before < milestone && after >= milestone);
}

export interface HabitStats {
  currentStreak: number;
  bestStreak: number;
  streakUnit: 'day' | 'week';
  consistency: { last7: Consistency; last30: Consistency; allTime: Consistency };
  recovery: RecoveryRate;
  votes: number;
  neverMissTwice: NeverMissTwice;
}

/** Everything the habit's page shows, from one pass over its history. */
export function habitStats(
  habit: TrackedHabit,
  entries: readonly EntryFacts[],
  options: TrackingOptions,
): HabitStats {
  const periods = trackingPeriods(habit, entries, options);
  const { today } = options;
  const todayEntry = entries.find((e) => e.habitId === habit.id && e.date === today);
  return {
    currentStreak: streakFromPeriods(periods),
    bestStreak: bestStreakFromPeriods(periods),
    streakUnit: streakUnit(habit, today),
    consistency: {
      last7: consistencyFromPeriods(periods, today, { days: 7 }),
      last30: consistencyFromPeriods(periods, today, { days: 30 }),
      allTime: consistencyFromPeriods(periods, today),
    },
    recovery: recoveryFromPeriods(periods, today),
    votes: habitVotes(habit, entries),
    neverMissTwice: neverMissTwiceFromPeriods(periods, todayEntry),
  };
}

/** The window of the consistency a habit's page and its card in the list lead with. */
export const HEADLINE_CONSISTENCY_DAYS = 30;
/** Days a habit's card in the list shows (its mini heatmap). */
export const RECENT_DAYS = 7;

export interface HabitOverview {
  /** The last `RECENT_DAYS` days, oldest first, today last, as the heatmap shows them. */
  recent: { date: LocalDate; status: DayStatus }[];
  /** Over the last `HEADLINE_CONSISTENCY_DAYS` days. */
  consistency: Consistency;
  /** From the periods it was tracked: a paused habit's is how it stood when it was paused. */
  neverMissTwice: NeverMissTwice;
}

/**
 * A habit's card in the Habits list (docs/04-ux-and-navigation.md §2.2): its last 7 days,
 * its consistency and its never-miss-twice state, from one pass over its history. The numbers are
 * the habit page's (`habitStats`), so the two never disagree.
 */
export function habitOverview(
  habit: TrackedHabit,
  entries: readonly EntryFacts[],
  options: TrackingOptions,
): HabitOverview {
  const { today } = options;
  const periods = trackingPeriods(habit, entries, options);
  const byDate = entriesByDate(habit, entries);
  const recent = Array.from({ length: RECENT_DAYS }, (_, index) => {
    const date = addDays(today, index - (RECENT_DAYS - 1));
    return { date, status: dayStatusFrom(habit, byDate, date, today) };
  });
  return {
    recent,
    consistency: consistencyFromPeriods(periods, today, { days: HEADLINE_CONSISTENCY_DAYS }),
    neverMissTwice: neverMissTwiceFromPeriods(periods, byDate.get(today)),
  };
}
