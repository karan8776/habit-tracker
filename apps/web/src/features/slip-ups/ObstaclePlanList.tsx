import {
  type Habit,
  ifThenSentence,
  type ObstaclePlan,
  planUsage,
  slipPatterns,
  suggestedThenResponse,
} from '@habit/shared';
import { useMemo, useState } from 'react';
import { useHabitPlans, usePlannerActions, useSlipUps } from '../../api/slip-ups';
import { Button } from '../../components/Button';
import { useToast } from '../../components/toast-context';
import { LoadState } from '../designer/LoadState';
import { ObstaclePlanForm, type PlanDraft } from './ObstaclePlanForm';
import { CATEGORY_LABELS, usageText } from './planner-text';

const NEW_PLAN = 'new';

/**
 * A habit's if-then plans (SP-1, SP-4): add, edit, disable or delete them. Changes save at once
 * (and offline). Used on the habit's page and in the Designer when editing a habit.
 */
export function ObstaclePlanList({ habit }: { habit: Habit }) {
  const plans = useHabitPlans(habit.id);
  const slipUps = useSlipUps();
  const actions = usePlannerActions();
  const toast = useToast();
  /** The plan being edited (its id), NEW_PLAN for the add form, or null. */
  const [editing, setEditing] = useState<string | null>(null);
  const readOnly = habit.status === 'archived';
  const usage = useMemo(
    () => slipPatterns((slipUps.data ?? []).filter((slip) => slip.habitId === habit.id)),
    [habit.id, slipUps.data],
  );

  if (!plans.data) {
    return <LoadState error={plans.error} onRetry={() => void plans.refetch()} />;
  }

  const suggestedThen = suggestedThenResponse(habit);
  const add = (draft: PlanDraft) => {
    actions.createPlan({ habitId: habit.id, ...draft, active: true });
    setEditing(null);
    toast.show({ message: 'Plan saved. When it happens, you already know what to do.' });
  };
  const save = (plan: ObstaclePlan, draft: PlanDraft) => {
    actions.updatePlan(plan, draft);
    setEditing(null);
  };

  return (
    <div className="flex flex-col gap-4">
      {plans.data.length === 0 ? (
        <p className="text-sm text-ink-muted">
          No if-then plans yet. Decide now what you’ll do when life gets in the way: “If it rains,
          then I will do a 10-minute indoor workout.”
        </p>
      ) : (
        <ul aria-label={`If-then plans for ${habit.name}`} className="divide-y divide-line">
          {plans.data.map((plan) => (
            <li key={plan.id} className="py-3 first:pt-0">
              {editing === plan.id ? (
                <ObstaclePlanForm
                  kind={habit.kind}
                  suggestedThen={suggestedThen}
                  initial={plan}
                  submitLabel="Save plan"
                  onSubmit={(draft) => save(plan, draft)}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <PlanItem
                  plan={plan}
                  usage={usageText(planUsage(usage, plan.id))}
                  readOnly={readOnly}
                  onEdit={() => setEditing(plan.id)}
                  onToggle={() => actions.updatePlan(plan, { active: !plan.active })}
                  onDelete={() => {
                    actions.deletePlan(plan);
                    toast.show({ message: 'Plan deleted. Slip-ups that used it keep their note.' });
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      )}

      {readOnly ? (
        <p className="text-sm text-ink-muted">Restore the habit to change its plans.</p>
      ) : editing === NEW_PLAN ? (
        <ObstaclePlanForm
          kind={habit.kind}
          suggestedThen={suggestedThen}
          submitLabel="Add plan"
          onSubmit={add}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <div>
          <Button variant="secondary" onClick={() => setEditing(NEW_PLAN)}>
            Add an if-then plan
          </Button>
        </div>
      )}
    </div>
  );
}

function PlanItem({
  plan,
  usage,
  readOnly,
  onEdit,
  onToggle,
  onDelete,
}: {
  plan: ObstaclePlan;
  usage: string;
  readOnly: boolean;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
}) {
  const sentence = ifThenSentence(plan);
  return (
    <div className="flex flex-col gap-2">
      <p className={plan.active ? 'font-medium' : 'font-medium text-ink-muted'}>{sentence}</p>
      <p className="flex flex-wrap gap-x-3 text-xs text-ink-muted">
        <span className="rounded-full bg-surface-muted px-2 py-0.5">
          {CATEGORY_LABELS[plan.category]}
        </span>
        <span>{usage}</span>
        {!plan.active && <span className="font-medium text-ink">Disabled</span>}
      </p>
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button variant="ghost" onClick={onEdit} aria-label={`Edit: ${sentence}`}>
            Edit
          </Button>
          <Button
            variant="ghost"
            onClick={onToggle}
            aria-label={`${plan.active ? 'Disable' : 'Enable'}: ${sentence}`}
          >
            {plan.active ? 'Disable' : 'Enable'}
          </Button>
          <Button variant="ghost" onClick={onDelete} aria-label={`Delete: ${sentence}`}>
            Delete
          </Button>
        </div>
      )}
    </div>
  );
}
