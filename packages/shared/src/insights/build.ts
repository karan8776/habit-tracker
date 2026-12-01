import {
  addDays,
  compareLocalDates,
  type LocalDate,
  startOfWeek,
  type Weekday,
  weekdayOf,
} from '../dates.js';
import type { Habit } from '../designer/schemas.js';
import { slipPatterns, type SlipFacts } from '../slip-ups/patterns.js';
import type { ObstaclePlan, SlipUp } from '../slip-ups/schemas.js';
import { isSettled, trackingPeriods, type TrackingPeriod } from '../tracker/periods.js';
import type { TrackedHabit } from '../tracker/schedule.js';
import type { EntryFacts } from '../tracker/schemas.js';
import { recoveryFromPeriods } from '../tracker/stats.js';
import type { Insights, InsightWeek, InsightWeekday } from './schemas.js';

/** A weekday needs this many settled due days before it can be called best or worst. */
export const MIN_WEEKDAY_DUE = 4;

export type InsightHabitFacts = TrackedHabit & Pick<Habit, 'name'>;
export type InsightSlipFacts = SlipFacts & Pick<SlipUp, 'habitId'>;
export type InsightPlanFacts = Pick<
  ObstaclePlan,
  'id' | 'habitId' | 'category' | 'ifTrigger' | 'thenResponse'
>;

const rateOf = (completed: number, due: number) => (due === 0 ? null : completed / due);

/** The weekday with the highest (`best`) or lowest (`worst`) rate, or null if it isn't clear. */
export function weekdayExtremes(weekdays: readonly InsightWeekday[]): {
  best: Weekday | null;
  worst: Weekday | null;
} {
  const ranked = weekdays
    .filter((day) => day.due >= MIN_WEEKDAY_DUE && day.rate !== null)
    .sort((a, b) => b.rate! - a.rate! || a.weekday - b.weekday);
  const first = ranked[0];
  const last = ranked.at(-1);
  if (!first || !last || first.rate === last.rate) return { best: null, worst: null };
  return { best: first.weekday, worst: last.weekday };
}

/**
 * The dashboard for the last `days` days (today included). Only settled periods count (today and a
 * running week never do), exactly like `consistency()`. Weekday figures use the habits due on a
 * given day; a `timesPerWeek` week isn't tied to a day, so it only feeds the trend and the totals.
 */
export function buildInsights(
  habits: readonly InsightHabitFacts[],
  entries: readonly EntryFacts[],
  slipUps: readonly InsightSlipFacts[],
  plans: readonly InsightPlanFacts[],
  { today, weekStartsOn = 1, days }: { today: LocalDate; weekStartsOn?: Weekday; days: number },
): Insights {
  const from = addDays(today, -(days - 1));
  const inWindow = (date: LocalDate) =>
    compareLocalDates(date, from) >= 0 && compareLocalDates(date, today) <= 0;
  const options = { today, weekStartsOn, from };

  let completed = 0;
  let due = 0;
  let full = 0;
  let misses = 0;
  let recoveries = 0;
  const weekMap = new Map<LocalDate, { completed: number; due: number }>();
  const weekdayTotals = Array.from({ length: 7 }, () => ({ completed: 0, due: 0 }));
  const habitRows: Insights['habits'] = [];
  const slipsInWindow = slipUps.filter((slip) => inWindow(slip.date));

  for (const habit of habits) {
    const periods = trackingPeriods(habit, entries, options).filter(
      (period: TrackingPeriod) =>
        compareLocalDates(period.end, from) >= 0 && isSettled(period.status),
    );
    let habitCompleted = 0;
    let habitDue = 0;
    let habitFull = 0;
    for (const period of periods) {
      const done = Math.min(period.completions, period.target);
      const doneFull = Math.min(period.full, done);
      habitCompleted += done;
      habitDue += period.target;
      habitFull += doneFull;

      const weekStart = startOfWeek(period.start, weekStartsOn);
      const week = weekMap.get(weekStart) ?? { completed: 0, due: 0 };
      week.completed += done;
      week.due += period.target;
      weekMap.set(weekStart, week);

      if (period.kind === 'day') {
        const weekday = weekdayTotals[weekdayOf(period.start)]!;
        weekday.completed += done;
        weekday.due += period.target;
      }
    }
    const recovery = recoveryFromPeriods(periods, today);
    misses += recovery.misses;
    recoveries += recovery.recoveries;

    completed += habitCompleted;
    due += habitDue;
    full += habitFull;
    habitRows.push({
      habitId: habit.id,
      name: habit.name,
      rate: rateOf(habitCompleted, habitDue),
      due: habitDue,
      full: habitFull,
      minimum: habitCompleted - habitFull,
      slips: slipsInWindow.filter((slip) => slip.habitId === habit.id).length,
    });
  }

  const weeks: InsightWeek[] = [...weekMap]
    .sort(([a], [b]) => compareLocalDates(a, b))
    .map(([weekStart, week]) => ({
      weekStart,
      rate: rateOf(week.completed, week.due),
      due: week.due,
    }));
  const weekdays: InsightWeekday[] = weekdayTotals.map((total, index) => ({
    weekday: index as Weekday,
    rate: rateOf(total.completed, total.due),
    due: total.due,
    completed: total.completed,
  }));
  const { best, worst } = weekdayExtremes(weekdays);

  const patterns = slipPatterns(slipsInWindow);
  const planItems = patterns.byPlan.flatMap((usage) => {
    const plan = plans.find((candidate) => candidate.id === usage.obstaclePlanId);
    const habit = plan && habits.find((candidate) => candidate.id === plan.habitId);
    if (!plan || !habit || usage.used === 0) return [];
    return [
      {
        planId: plan.id,
        habitName: habit.name,
        category: plan.category,
        ifTrigger: plan.ifTrigger,
        thenResponse: plan.thenResponse,
        used: usage.used,
        worked: usage.worked,
        rate: usage.rate,
      },
    ];
  });

  return {
    days,
    from,
    to: today,
    overall: {
      rate: rateOf(completed, due),
      completed,
      due,
      full,
      minimum: completed - full,
      fullShare: rateOf(full, completed),
      slips: slipsInWindow.length,
      recoveryRate: rateOf(recoveries, misses),
    },
    weeks,
    weekdays,
    bestWeekday: best,
    worstWeekday: worst,
    habits: habitRows,
    plans: {
      used: patterns.plans.used,
      worked: patterns.plans.worked,
      rate: patterns.plans.rate,
      items: planItems,
    },
  };
}
