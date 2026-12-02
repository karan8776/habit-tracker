import type { Enjoyment, Habit, HabitDecision, Law, ReviewDecisionInput } from '@habit/shared';
import { LAWS } from '@habit/shared';
import { suggestedLevelUpMeasure, suggestedScaleDownMeasure } from './level-suggestions';

/**
 * A fresh `ReviewDecisionInput` for a decision, with sensible defaults filled in: used both when
 * the user picks a decision in step 4, and when expanding a resumed draft's slim, saved shape
 * (`ReviewDecisionSchema`) back into the dialog's working shape. `lawToFix` and `enjoyment` are
 * choices, not numbers to re-suggest, so a draft keeps them exactly: every place that rebuilds a
 * decision goes through here so none of them can drop the "how it felt" answer.
 */
export function defaultDecisionInput(
  habit: Habit,
  decision: HabitDecision,
  { note = null, lawToFix, enjoyment }: DecisionExtras = {},
): ReviewDecisionInput {
  const input = decisionInput(habit, decision, note, lawToFix);
  return enjoyment ? { ...input, enjoyment } : input;
}

/** What survives a change of decision (or a resumed draft) besides the decision itself. */
export interface DecisionExtras {
  note?: string | null;
  lawToFix?: Law;
  enjoyment?: Enjoyment | null;
}

function decisionInput(
  habit: Habit,
  decision: HabitDecision,
  note: string | null,
  lawToFix: Law | undefined,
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
