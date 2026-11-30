import type { LocalDate } from '../dates.js';
import {
  archiveHabit,
  pauseHabit,
  withMeasureChange,
  withScheduleChange,
} from '../designer/habit-changes.js';
import type { Habit, RuleIssue } from '../designer/schemas.js';
import type { ReviewDecisionInput } from './schemas.js';

/*
 * Applying a weekly review's decisions (docs/modules/04-weekly-review.md §4). Pure functions, like
 * the habit changes they build on: the API applies them in the complete transaction, and they
 * return the SAME habit when nothing changes.
 *
 * `redesign` doesn't change the habit record: it's a flag the review itself carries (the saved
 * `ReviewDecision.lawToFix`). Today's "needs redesign" link reads the latest completed review's
 * decisions, so a redesign a later edit already addressed doesn't need a separate flag to clear.
 */

/** Level up (+1) or scale down: the new level and measure, recorded in `levelHistory` from today. */
function withLevelAndMeasure(
  habit: Habit,
  level: number,
  measure: Habit['measure'],
  today: LocalDate,
): Habit {
  return {
    ...habit,
    level,
    measure,
    levelHistory: withMeasureChange(habit.levelHistory, measure, level, today, habit.startDate),
  };
}

/** Applies one decision to the habit it's about. `today` is the device's local date (rule 4). */
export function applyDecision(habit: Habit, input: ReviewDecisionInput, today: LocalDate): Habit {
  switch (input.decision) {
    case 'keep':
    case 'redesign':
      return habit;
    case 'pause':
      return pauseHabit(habit, today);
    case 'archive':
      return archiveHabit(habit, today);
    case 'level-up': {
      const next = withLevelAndMeasure(habit, habit.level + 1, input.measure, today);
      return input.fullVersion !== null ? { ...next, fullVersion: input.fullVersion } : next;
    }
    case 'scale-down': {
      let next = habit;
      if (input.measure) next = withLevelAndMeasure(next, next.level, input.measure, today);
      if (input.schedule) {
        next = {
          ...next,
          schedule: input.schedule,
          scheduleHistory: withScheduleChange(
            next.scheduleHistory,
            input.schedule,
            today,
            next.startDate,
          ),
        };
      }
      return next;
    }
  }
}

export const MISSING_SCALE_DOWN_CHANGE = 'Choose a smaller target, fewer days, or both';
export const MEASURE_TYPE_LOCKED = 'A review can change the target, not how the habit is measured';

/**
 * Rules a decision needs the habit for (the request's own shape is checked by
 * `ReviewDecisionInputSchema`): a scale-down must actually change something, and a review can't
 * switch a habit between check / count / duration (that's a Designer edit, not a review decision).
 */
export function reviewDecisionIssues(
  habit: Pick<Habit, 'measure'>,
  input: ReviewDecisionInput,
): RuleIssue[] {
  const issues: RuleIssue[] = [];
  if (input.decision === 'scale-down' && !input.measure && !input.schedule) {
    issues.push({ path: ['decisions', 'scale-down'], message: MISSING_SCALE_DOWN_CHANGE });
  }
  if (
    (input.decision === 'level-up' || input.decision === 'scale-down') &&
    input.measure &&
    input.measure.type !== habit.measure.type
  ) {
    issues.push({ path: ['decisions', 'measure', 'type'], message: MEASURE_TYPE_LOCKED });
  }
  return issues;
}

export const MISSING_DECISION = 'Choose a decision for every active habit';
export const MISSING_FOCUS = 'Set one focus for next week';

/**
 * Business rule 5: a decision for every active habit, and a focus for next week, before a review
 * can be completed. (Text prompts besides the focus stay optional.)
 */
export function completeReviewIssues(
  activeHabitIds: readonly string[],
  decisions: readonly Pick<ReviewDecisionInput, 'habitId'>[],
  focusNextWeek: string,
): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const decided = new Set(decisions.map((decision) => decision.habitId));
  if (activeHabitIds.some((id) => !decided.has(id))) {
    issues.push({ path: ['decisions'], message: MISSING_DECISION });
  }
  if (!focusNextWeek.trim()) {
    issues.push({ path: ['focusNextWeek'], message: MISSING_FOCUS });
  }
  return issues;
}
