import { topCategories } from '../slip-ups/patterns.js';
import type { Law } from '../designer/schemas.js';
import type { SlipCategory, SlipPatterns } from '../slip-ups/schemas.js';
import type { Enjoyment, HabitWeekStats } from './schemas.js';

/*
 * The Goldilocks suggestion (docs/03-data-model.md §5.8, Ch. 19 "stay in the Goldilocks zone").
 * Thresholds are constants here, as the spec asks, so they're easy to tune later.
 */

/** Full-completion rate this week AND last week, for a level-up suggestion. */
export const GOLDILOCKS_LEVEL_UP_RATE = 0.9;
/** Below this consistency, a scale-down is suggested. */
export const GOLDILOCKS_SCALE_DOWN_RATE = 0.6;
/** This many slip-ups sharing a category suggest an if-then plan for it. */
export const GOLDILOCKS_SLIP_CATEGORY_THRESHOLD = 3;

/** How the habit felt in this review and in the previous week's completed one (§5.8, WR-11). */
export interface EnjoymentHistory {
  thisWeek?: Enjoyment | null;
  lastWeek?: Enjoyment | null;
}

export interface GoldilocksSuggestion {
  decision: 'level-up' | 'keep' | 'scale-down' | 'redesign';
  reason: string;
  /** A `redesign` suggestion: the law to fix. */
  lawToFix?: Law;
  /** An extra line under the reason. */
  note?: string;
  /** Rule 4: the slip category to write (or improve) an if-then plan for, if any came up enough. */
  obstacleCategory?: SlipCategory;
}

/**
 * One habit's suggestion (§5.8). `previous` is the same habit's stats for the week before (or
 * undefined for a habit with no prior week): a level-up needs **two** weeks at ≥ 90%, so a single
 * great week doesn't push the target up before it's proven sustainable.
 */
export function goldilocksSuggestion(
  stats: Pick<HabitWeekStats, 'due' | 'done' | 'minimum' | 'consistency'>,
  previous: Pick<HabitWeekStats, 'consistency'> | undefined,
  patterns: Pick<SlipPatterns, 'byCategory'>,
  enjoyment: EnjoymentHistory = {},
): GoldilocksSuggestion {
  const fullRate = stats.due === 0 ? 0 : stats.done / stats.due;
  let decision: GoldilocksSuggestion['decision'];
  let reason: string;
  let lawToFix: Law | undefined;
  let note: string | undefined;
  const choreNow = enjoyment.thisWeek === 'chore';

  if (
    fullRate >= GOLDILOCKS_LEVEL_UP_RATE &&
    (previous?.consistency ?? 0) >= GOLDILOCKS_LEVEL_UP_RATE
  ) {
    decision = 'level-up';
    reason = 'The full version happened almost every time, two weeks running.';
    if (choreNow) note = 'Too easy can feel dull: a bit more challenge keeps it interesting.';
  } else if (stats.consistency < GOLDILOCKS_SCALE_DOWN_RATE) {
    decision = 'scale-down';
    reason = 'Consistency dropped below 60% this week.';
  } else if (choreNow && enjoyment.lastWeek === 'chore') {
    // Boredom, not failure (Ch. 19): the numbers are fine, but it has felt like a chore twice.
    decision = 'redesign';
    lawToFix = 'attractive';
    reason =
      'It’s felt like a chore two weeks running. Make it more attractive: a temptation bundle, a reframe or a new ritual.';
  } else {
    decision = 'keep';
    reason =
      stats.minimum > stats.done
        ? 'Mostly the 2-minute version this week. Keep the level, strengthen a law.'
        : 'Steady and sustainable. Keep the level, strengthen a law.';
  }

  const top = topCategories(patterns)[0];
  const obstacleCategory =
    top && top.count >= GOLDILOCKS_SLIP_CATEGORY_THRESHOLD ? top.category : undefined;
  return { decision, reason, lawToFix, note, obstacleCategory };
}
