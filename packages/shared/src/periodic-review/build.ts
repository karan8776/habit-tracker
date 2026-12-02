import {
  addDays,
  compareLocalDates,
  differenceInDays,
  type LocalDate,
  type Weekday,
} from '../dates.js';
import {
  buildInsights,
  type InsightHabitFacts,
  type InsightPlanFacts,
  type InsightSlipFacts,
} from '../insights/build.js';
import type { Habit } from '../designer/schemas.js';
import type { EntryFacts } from '../tracker/schemas.js';
import { identityVotes } from '../tracker/stats.js';
import {
  type Alignment,
  EMPTY_PERIOD_REFLECTION,
  FOCUS_REQUIRED,
  type IdentityIntegrity,
  type PeriodicReview,
  type PeriodKind,
  type PeriodReflection,
  type PeriodStats,
  type SavedPeriodicReview,
} from './schemas.js';

/** Rate thresholds for how well the facts back up an identity. */
export const STRONG_ALIGNMENT = 0.8;
export const MIXED_ALIGNMENT = 0.5;

const pad = (value: number) => String(value).padStart(2, '0');

/** `2026-11-27` → `2026-11` (monthly) or `2026` (annual). */
export const periodOf = (kind: PeriodKind, date: LocalDate): string =>
  kind === 'monthly' ? date.slice(0, 7) : date.slice(0, 4);

/** First and last day of a month (`2026-02`) or a year (`2026`). */
export function periodRange(kind: PeriodKind, period: string): { from: LocalDate; to: LocalDate } {
  const year = Number(period.slice(0, 4));
  if (kind === 'annual') return { from: `${period}-01-01`, to: `${period}-12-31` };
  const month = Number(period.slice(5, 7));
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${period}-01`, to: `${period}-${pad(lastDay)}` };
}

/** The month or year before. */
export function previousPeriod(kind: PeriodKind, period: string): string {
  if (kind === 'annual') return String(Number(period) - 1).padStart(4, '0');
  return periodOf('monthly', addDays(periodRange('monthly', period).from, -1));
}

export function alignmentOf(rate: number | null): Alignment {
  if (rate === null) return 'untested';
  if (rate >= STRONG_ALIGNMENT) return 'strong';
  return rate >= MIXED_ALIGNMENT ? 'mixed' : 'weak';
}

export interface PeriodIdentity {
  id: string;
  statement: string;
}

/**
 * The insights for one whole month or year, with the day after the period standing in as "today"
 * for a period that is over, so its last day counts like any settled day.
 */
function insightsFor(
  kind: PeriodKind,
  period: string,
  habits: readonly InsightHabitFacts[],
  entries: readonly EntryFacts[],
  slipUps: readonly InsightSlipFacts[],
  plans: readonly InsightPlanFacts[],
  { today, weekStartsOn }: { today: LocalDate; weekStartsOn: Weekday },
) {
  const range = periodRange(kind, period);
  const end = compareLocalDates(range.to, today) < 0 ? range.to : today;
  const asOf = compareLocalDates(range.to, today) < 0 ? addDays(range.to, 1) : today;
  const within = <T extends { date: LocalDate }>(rows: readonly T[]) =>
    rows.filter(
      (row) =>
        compareLocalDates(row.date, range.from) >= 0 && compareLocalDates(row.date, end) <= 0,
    );
  const insights = buildInsights(habits, within(entries), within(slipUps), plans, {
    today: asOf,
    weekStartsOn,
    days: differenceInDays(asOf, range.from) + 1,
  });
  return { ...insights, from: range.from, to: end };
}

/**
 * Everything a monthly or annual review shows. Rates come from `buildInsights` (so they agree with
 * the Tracker, the weekly review and the Insights dashboard); the integrity report runs the same
 * rules per identity over only the habits linked to it.
 */
export function buildPeriodStats(
  habits: readonly (InsightHabitFacts & Pick<Habit, 'identityId'>)[],
  entries: readonly EntryFacts[],
  slipUps: readonly InsightSlipFacts[],
  plans: readonly InsightPlanFacts[],
  identities: readonly PeriodIdentity[],
  options: { today: LocalDate; weekStartsOn?: Weekday; kind: PeriodKind; period: string },
): PeriodStats {
  const { kind, period, today, weekStartsOn = 1 } = options;
  const rules = { today, weekStartsOn };
  const insights = insightsFor(kind, period, habits, entries, slipUps, plans, rules);
  const previous = insightsFor(
    kind,
    previousPeriod(kind, period),
    habits,
    entries,
    slipUps,
    plans,
    rules,
  );

  const range = { start: insights.from, end: insights.to };
  const votes = identityVotes(habits, entries, { range });
  const rows: IdentityIntegrity[] = identities.map((identity) => {
    const linked = habits.filter((habit) => habit.identityId === identity.id);
    const own = insightsFor(kind, period, linked, entries, [], [], rules).overall;
    return {
      identityId: identity.id,
      statement: identity.statement,
      votes: votes.find((vote) => vote.identityId === identity.id)?.votes ?? 0,
      completed: own.completed,
      due: own.due,
      rate: own.rate,
      alignment: alignmentOf(own.rate),
    };
  });

  return { insights, previousRate: previous.overall.rate, identities: rows };
}

/** What stops a review from being completed (empty when it can be). */
export function completePeriodIssues(reflection: PeriodReflection): string[] {
  return reflection.focus ? [] : [FOCUS_REQUIRED];
}

/** The stats a review shows: frozen once completed, else the `live` ones (only built if needed). */
export function periodStatsToShow(
  saved: Pick<SavedPeriodicReview, 'status' | 'stats'> | null | undefined,
  live: () => PeriodStats,
): PeriodStats {
  return saved?.status === 'completed' && saved.stats ? saved.stats : live();
}

/**
 * One month or year as it is shown: the saved review if there is one (else an empty draft) with
 * the given stats. The API's `GET /periodic-reviews/:kind/:period` and the web app (offline too)
 * build it the same way.
 */
export function periodicReviewOf(
  kind: PeriodKind,
  period: string,
  saved: Pick<SavedPeriodicReview, 'status' | 'reflection' | 'completedAt' | 'updatedAt'> | null,
  stats: PeriodStats,
  today: LocalDate,
): PeriodicReview {
  const range = periodRange(kind, period);
  return {
    kind,
    period,
    from: range.from,
    to: range.to,
    inProgress: compareLocalDates(range.to, today) >= 0,
    status: saved?.status ?? 'draft',
    stats,
    reflection: saved?.reflection ?? EMPTY_PERIOD_REFLECTION,
    completedAt: saved?.completedAt ?? null,
    updatedAt: saved?.updatedAt ?? null,
  };
}
