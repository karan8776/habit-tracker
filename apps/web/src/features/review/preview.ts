import {
  addDays,
  buildWeekSnapshot,
  compareLocalDates,
  compareWithPreviousWeek,
  type DateRange,
  type Enjoyment,
  type Habit,
  type HabitEntry,
  goldilocksSuggestion,
  type LocalDate,
  type ReviewPreview,
  type SlipUp,
  slipPatterns,
  type Weekday,
  weekRange,
} from '@habit/shared';

/*
 * The weekly scoreboard, computed on the device (docs/modules/04-weekly-review.md §3 step 1):
 * exactly `ReviewsService.preview()`'s own logic (apps/api/.../reviews.service.ts), but run here
 * against the habits, check-ins and slip-ups the Tracker already keeps cached, so it works
 * offline too and never needs a request of its own.
 */

/** How each habit felt, by habit id: this week's answers, and last week's completed review's. */
export interface FeltByHabit {
  thisWeek?: Readonly<Record<string, Enjoyment | null | undefined>>;
  lastWeek?: Readonly<Record<string, Enjoyment | null | undefined>>;
}

/** The "how it felt" answers of a list of decisions, by habit id. */
export function enjoymentByHabit(
  decisions: readonly { habitId: string; enjoyment?: Enjoyment | null }[] | undefined,
): Record<string, Enjoyment | null> {
  return Object.fromEntries((decisions ?? []).map((d) => [d.habitId, d.enjoyment ?? null]));
}

const inRange = (date: LocalDate, range: DateRange) =>
  compareLocalDates(date, range.start) >= 0 && compareLocalDates(date, range.end) <= 0;

export function buildReviewPreview(
  habits: readonly Habit[],
  entries: readonly HabitEntry[],
  slipUps: readonly SlipUp[],
  weekStart: LocalDate,
  { today, weekStartsOn }: { today: LocalDate; weekStartsOn: Weekday },
  felt: FeltByHabit = {},
): ReviewPreview {
  const week = weekRange(weekStart, weekStartsOn);
  const previousWeek = weekRange(addDays(week.start, -7), weekStartsOn);
  const options = { today, weekStartsOn };
  const current = buildWeekSnapshot(habits, entries, slipUps, week, options);
  const previous = buildWeekSnapshot(habits, entries, slipUps, previousWeek, options);
  const comparison = compareWithPreviousWeek(current.habitStats, previous.habitStats);

  const suggestions = current.habitStats.map((stats) => {
    const prior = previous.habitStats.find((p) => p.habitId === stats.habitId);
    const habitSlips = slipUps.filter(
      (slip) => slip.habitId === stats.habitId && inRange(slip.date, week),
    );
    return {
      habitId: stats.habitId,
      ...goldilocksSuggestion(stats, prior, slipPatterns(habitSlips), {
        thisWeek: felt.thisWeek?.[stats.habitId],
        lastWeek: felt.lastWeek?.[stats.habitId],
      }),
    };
  });

  return {
    weekStart: week.start,
    weekEnd: week.end,
    inProgress: compareLocalDates(today, week.end) < 0,
    habitStats: current.habitStats,
    identityVotes: current.identityVotes,
    comparison,
    suggestions,
  };
}
