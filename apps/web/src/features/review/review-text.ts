import {
  addDays,
  type Enjoyment,
  type Habit,
  type HabitDecision,
  type Law,
  compareLocalDates,
  type LocalDate,
  type WeeklyReview,
  type Weekday,
  weekRange,
} from '@habit/shared';

/* Words and small lookups for the Weekly Review (docs/modules/04-weekly-review.md). */

export const DECISION_LABELS: Record<HabitDecision, string> = {
  keep: 'Keep',
  'level-up': 'Level up',
  'scale-down': 'Scale down',
  redesign: 'Redesign',
  pause: 'Pause',
  archive: 'Archive',
};

/** "How did it feel?" (WR-11): short chips, in the order from worst to best. */
export const ENJOYMENT_LABELS: Record<Enjoyment, string> = {
  chore: 'A chore',
  ok: 'OK',
  enjoyable: 'Enjoyable',
};

export const DECISION_DESCRIPTIONS: Record<HabitDecision, string> = {
  keep: 'No change. Strengthen a law if one felt weak.',
  'level-up': 'A bigger target, suggested from this week’s numbers.',
  'scale-down': 'A smaller target, or fewer days.',
  redesign: 'Flag it for a redesign. Today will link to the Designer.',
  pause: 'Stop tracking it for now, without losing its history.',
  archive: 'Done with this habit, or it’s not working as designed.',
};

/** How many weeks back the review-ready banner looks for something unreviewed (§5 rule 4). */
const LOOKBACK_WEEKS = 4;

/**
 * Weeks due for a review and not yet completed, oldest first (§5 rule 2 and 4): a week becomes
 * due once its review day has come (even if the week itself hasn't ended), and stays offered
 * until it's completed, up to 4 weeks back. `since` (typically the earliest habit's start date)
 * drops a week that ended before there was anything to review at all — otherwise a brand-new
 * account would open to a backlog of weeks before it existed.
 */
export function unreviewedWeeks(
  reviews: readonly WeeklyReview[],
  today: LocalDate,
  weekStartsOn: Weekday,
  reviewDay: Weekday,
  since?: LocalDate,
): LocalDate[] {
  const currentWeekStart = weekRange(today, weekStartsOn).start;
  const reviewOffset = (reviewDay - weekStartsOn + 7) % 7;
  const completed = new Set(
    reviews.filter((review) => review.status === 'completed').map((review) => review.weekStart),
  );
  const due: LocalDate[] = [];
  for (let back = 0; back < LOOKBACK_WEEKS; back++) {
    const start = addDays(currentWeekStart, -7 * back);
    const reviewDate = addDays(start, reviewOffset);
    if (compareLocalDates(today, reviewDate) < 0) continue;
    if (since && compareLocalDates(addDays(start, 6), since) < 0) continue;
    if (completed.has(start)) continue;
    due.push(start);
  }
  return due.sort(compareLocalDates);
}

export interface RedesignFlag {
  habit: Habit;
  lawToFix: Law;
}

/**
 * Active habits the most recent completed review flagged "redesign" (§4): read fresh each time,
 * so the next completed review (whatever it decides) naturally replaces this one — there's no
 * flag on the habit itself to clear.
 */
export function latestRedesigns(
  reviews: readonly WeeklyReview[],
  habits: readonly Habit[],
): RedesignFlag[] {
  const completed = reviews.filter((review) => review.status === 'completed');
  const latest = completed.reduce<WeeklyReview | undefined>(
    (newest, review) =>
      !newest || compareLocalDates(review.weekStart, newest.weekStart) > 0 ? review : newest,
    undefined,
  );
  if (!latest) return [];
  return latest.decisions.flatMap((decision) => {
    if (decision.decision !== 'redesign' || !decision.lawToFix) return [];
    const habit = habits.find((h) => h.id === decision.habitId && h.status === 'active');
    return habit ? [{ habit, lawToFix: decision.lawToFix }] : [];
  });
}
