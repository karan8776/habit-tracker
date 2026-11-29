import {
  type Habit,
  ifThenSentence,
  LAW_TITLES,
  type ObstaclePlan,
  type SlipUp,
  sortSlipUps,
} from '@habit/shared';
import { Link } from '../../components/Link';
import { formatDay } from '../../lib/format';
import { CATEGORY_LABELS, designerStepUrl, outcomeText } from './planner-text';

/**
 * A habit's slip-up log, newest first (docs/04-ux-and-navigation.md §2.4): what happened, whether a
 * plan applied (a plan deleted since is named as such), the weakest law with a link to its
 * Designer step, and the next step that was planned.
 */
export function SlipUpLog({
  habit,
  slipUps,
  plans,
}: {
  habit: Habit;
  slipUps: readonly SlipUp[];
  /** The live plans: a slip's plan that isn't here was deleted. */
  plans: readonly ObstaclePlan[];
}) {
  return (
    <ol aria-label={`Slip-ups for ${habit.name}`} className="divide-y divide-line">
      {sortSlipUps(slipUps).map((slip) => {
        const plan = plans.find((p) => p.id === slip.obstaclePlanId);
        const law = slip.lawToStrengthen;
        return (
          <li key={slip.id} className="flex flex-col gap-1 py-3 text-sm first:pt-0">
            <p>
              <span className="font-medium">
                {formatDay(slip.date, { weekday: 'short', day: 'numeric', month: 'short' })}
              </span>{' '}
              <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs text-ink-muted">
                {CATEGORY_LABELS[slip.category]}
              </span>
            </p>
            <p>{slip.whatHappened}</p>
            <p className="text-ink-muted">
              {outcomeText(slip)}
              {plan
                ? `: ${ifThenSentence(plan)}`
                : slip.obstaclePlanId !== null && ' (a deleted plan)'}
            </p>
            {law && (
              <p className="text-ink-muted">
                Weakest law: {LAW_TITLES[habit.kind][law]}
                {habit.status !== 'archived' && (
                  <>
                    {' · '}
                    <Link
                      to={designerStepUrl(habit.id, law)}
                      className="press font-medium text-brand underline-offset-4 hover:underline"
                    >
                      Strengthen it
                    </Link>
                  </>
                )}
              </p>
            )}
            <p>
              <span className="text-ink-muted">Next step:</span> {slip.recoveryAction}
            </p>
            {slip.newPlanCreated && (
              <p className="text-ink-muted">Turned into a new if-then plan.</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
