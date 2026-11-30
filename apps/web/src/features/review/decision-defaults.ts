import type { Habit, HabitDecision, Law, ReviewDecisionInput } from '@habit/shared';
import { LAWS } from '@habit/shared';
import { suggestedLevelUpMeasure, suggestedScaleDownMeasure } from './level-suggestions';

/**
 * A fresh `ReviewDecisionInput` for a decision, with sensible defaults filled in: used both when
 * the user picks a decision in step 4, and when expanding a resumed draft's slim, saved shape
 * (`ReviewDecisionSchema`) back into the dialog's working shape — `lawToFix` is the one field a
 * draft keeps exactly, since it's a choice, not a number to re-suggest.
 */
export function defaultDecisionInput(
  habit: Habit,
  decision: HabitDecision,
  note: string | null,
  lawToFix?: Law,
): ReviewDecisionInput {
  switch (decision) {
    case 'keep':
    case 'pause':
    case 'archive':
      return { habitId: habit.id, decision, note };
    case 'level-up':
      return {
        habitId: habit.id,
        decision,
        measure: suggestedLevelUpMeasure(habit.measure),
        fullVersion: habit.fullVersion,
        note,
      };
    case 'scale-down':
      return {
        habitId: habit.id,
        decision,
        measure: suggestedScaleDownMeasure(habit.measure),
        schedule: undefined,
        note,
      };
    case 'redesign':
      return { habitId: habit.id, decision, lawToFix: lawToFix ?? LAWS[0], note };
  }
}
