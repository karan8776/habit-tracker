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
import { dayPartOf } from '../tracker/today.js';
import type { TrackedHabit } from '../tracker/schedule.js';
import type { EntryFacts } from '../tracker/schemas.js';
import { recoveryFromPeriods } from '../tracker/stats.js';
import {
  INSIGHT_DAY_PARTS,
  type InsightDayPart,
  type InsightDayPartName,
  type Insights,
  type InsightWeek,
  type InsightWeekday,
} from './schemas.js';

/** A weekday needs this many settled due days before it can be called best or worst. */
export const MIN_WEEKDAY_DUE = 4;

/** `design` holds the intention time that places a habit in a part of the day (IN-7). */
export type InsightHabitFacts = TrackedHabit & Pick<Habit, 'name' | 'design'>;
export type InsightSlipFacts = SlipFacts & Pick<SlipUp, 'habitId'>;
export type InsightPlanFacts = Pick<
  ObstaclePlan,
  'id' | 'habitId' | 'category' | 'ifTrigger' | 'thenResponse'
>;

/** A part of the day needs this many settled periods before it can be called best or worst. */
export const MIN_DAY_PART_PERIODS = 4;

const rateOf = (completed: number, due: number) => (due === 0 ? null : completed / due);

/** The first and last of items already sorted from best to worst, or none if they tie. */
function extremes<T extends { rate: number | null }>(ranked: readonly T[]) {
  const first = ranked[0];
  const last = ranked.at(-1);
  if (!first || !last || first.rate === last.rate) return { best: null, worst: null };
  return { best: first, worst: last };
}

/** The weekday with the highest (`best`) or lowest (`worst`) rate, or null if it isn't clear. */
export function weekdayExtremes(weekdays: readonly InsightWeekday[]): {
  best: Weekday | null;
  worst: Weekday | null;
} {
  const { best, worst } = extremes(
    weekdays
      .filter((day) => day.due >= MIN_WEEKDAY_DUE && day.rate !== null)
      .sort((a, b) => b.rate! - a.rate! || a.weekday - b.weekday),
  );
  return { best: best?.weekday ?? null, worst: worst?.weekday ?? null };
}

/**
 * The part of the day with the highest (`best`) or lowest (`worst`) rate (IN-7). Only parts with
 * enough settled periods are compared, so a person with no afternoon habit still gets an answer
 * from the other two; null while fewer than two can be told apart.
 */
export function dayPartExtremes(dayParts: readonly InsightDayPart[]): {
  best: InsightDayPartName | null;
  worst: InsightDayPartName | null;
} {
  const { best, worst } = extremes(
    dayParts
      .filter((part) => part.periods >= MIN_DAY_PART_PERIODS && part.rate !== null)
      .sort(
        (a, b) =>
          b.rate! - a.rate! ||
          INSIGHT_DAY_PARTS.indexOf(a.part) - INSIGHT_DAY_PARTS.indexOf(b.part),
      ),
  );
  return { best: best?.part ?? null, worst: worst?.part ?? null };
}

/** The first day of the last `days` days, today included. */
export const insightsWindowStart = (today: LocalDate, days: number): LocalDate =>
  addDays(today, -(days - 1));

/**
 * The dashboard from every check-in and slip-up one has (the web app holds all of them): only the
 * rows from the window's first day on are read, as the API reads them from the database, so a week
 * that straddles that day counts the same on the device and on the server.
 */
export function buildWindowInsights(
  habits: readonly InsightHabitFacts[],
  entries: readonly EntryFacts[],
  slipUps: readonly InsightSlipFacts[],
  plans: readonly InsightPlanFacts[],
  options: { today: LocalDate; weekStartsOn?: Weekday; days: number },
): Insights {
  const from = insightsWindowStart(options.today, options.days);
  const since = <T extends { date: LocalDate }>(rows: readonly T[]) =>
    rows.filter((row) => compareLocalDates(row.date, from) >= 0);
  return buildInsights(habits, since(entries), since(slipUps), plans, options);
}

/**
 * The dashboard for the last `days` days (today included). Only settled periods count (today and a
 * running week never do), exactly like `consistency()`. Weekday figures use the habits due on a
 * given day; a `timesPerWeek` week isn't tied to a day, so it only feeds the trend and the totals.
 * The caller passes the rows from the window's first day on (`buildWindowInsights` does that).
 */
export function buildInsights(
  habits: readonly InsightHabitFacts[],
  entries: readonly EntryFacts[],
  slipUps: readonly InsightSlipFacts[],
  plans: readonly InsightPlanFacts[],
  { today, weekStartsOn = 1, days }: { today: LocalDate; weekStartsOn?: Weekday; days: number },
): Insights {
  const from = insightsWindowStart(today, days);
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
  const dayPartTotals = new Map(
    INSIGHT_DAY_PARTS.map((part) => [part, { completed: 0, due: 0, periods: 0 }]),
  );
  const habitRows: Insights['habits'] = [];
  const slipsInWindow = slipUps.filter((slip) => inWindow(slip.date));

  for (const habit of habits) {
    // A build habit's part of the day is its planned time, not when it was logged (IN-7). A habit
    // you're breaking has no intention time, so it isn't placed.
    const part =
      habit.kind === 'build' ? dayPartOf(habit.design.obvious.implementationIntention?.time) : null;
    const partTotal = part && part !== 'anytime' ? dayPartTotals.get(part) : undefined;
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

      if (partTotal) {
        partTotal.completed += done;
        partTotal.due += period.target;
        partTotal.periods += 1;
      }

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
  const dayParts: InsightDayPart[] = INSIGHT_DAY_PARTS.map((part) => {
    const total = dayPartTotals.get(part)!;
    return { part, rate: rateOf(total.completed, total.due), ...total };
  });
  const partExtremes = dayPartExtremes(dayParts);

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
    dayParts,
    bestDayPart: partExtremes.best,
    worstDayPart: partExtremes.worst,
    habits: habitRows,
    plans: {
      used: patterns.plans.used,
      worked: patterns.plans.worked,
      rate: patterns.plans.rate,
      items: planItems,
    },
  };
}
