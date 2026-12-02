import {
  type Habit,
  type LocalDate,
  type ObstaclePlan,
  type ObstaclePlanInput,
  type ObstaclePlanPatch,
  type RuleIssue,
  type SlipUpInput,
  type SlipUp,
  SlipUpInputSchema,
  slipUpIssues,
  type SlipUpRequest,
  sortPlans,
} from '@habit/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useSync } from './sync/sync-context';
import { queryKeys } from './query-keys';
import { useOutbox } from './sync/outbox-context';
import {
  type CreatePlanVariables,
  type DeletePlanVariables,
  type LogSlipUpVariables,
  OutboxKind,
  type UpdatePlanVariables,
} from './sync/operations';

/*
 * Resource hooks for Module 3 (if-then plans and slip-ups). Both lists are small, so the device
 * keeps all of them (filtered per habit on the device): plans and the slip-up log work offline,
 * and every change goes through the outbox.
 */

/** Every live if-then plan of every habit. */
export function usePlans() {
  const sync = useSync();
  return useQuery(sync.query<ObstaclePlan[]>(queryKeys.plans));
}

/** One habit's plans: active first, then oldest first. */
export function useHabitPlans(habitId: string | undefined) {
  const plans = usePlans();
  return {
    ...plans,
    data: plans.data && sortPlans(plans.data.filter((plan) => plan.habitId === habitId)),
  };
}

/** Every slip-up (kept up to date by the sync: `api/sync/pull.ts`). */
export function useSlipUps() {
  const sync = useSync();
  return useQuery(sync.query<SlipUp[]>(queryKeys.slipUps));
}

const warn = (error: unknown) => console.warn('Could not queue the change', error);

/** What was queued (as the server will store it), or why nothing was. */
export type SlipUpResult = { ok: true; input: SlipUpInput } | { ok: false; issues: RuleIssue[] };

/**
 * Plan and slip-up changes. Each shows at once (optimistic) and is sent in the background, in
 * order, also after being offline. `logSlipUp` checks the shared rules first and returns the
 * issues instead of queueing an invalid slip.
 */
export function usePlannerActions() {
  const outbox = useOutbox();
  return useMemo(() => {
    const enqueue = (kind: string, variables: unknown) =>
      void outbox.enqueue(kind, variables).catch(warn);
    return {
      createPlan(input: ObstaclePlanInput, id: string = crypto.randomUUID()): string {
        const variables: CreatePlanVariables = { id, input, createdAt: new Date().toISOString() };
        enqueue(OutboxKind.CreatePlan, variables);
        return id;
      },
      /** `baseVersion`: the version the user started editing (sent as If-Match). */
      updatePlan(plan: ObstaclePlan, changes: ObstaclePlanPatch, baseVersion = plan.version) {
        const variables: UpdatePlanVariables = {
          id: plan.id,
          version: baseVersion,
          changes,
          name: plan.ifTrigger,
        };
        enqueue(OutboxKind.UpdatePlan, variables);
      },
      deletePlan(plan: ObstaclePlan) {
        const variables: DeletePlanVariables = { id: plan.id, name: plan.ifTrigger };
        enqueue(OutboxKind.DeletePlan, variables);
      },
      /** Logs a slip (the day is marked missed too). `plans`: the habit's, to check the one named. */
      logSlipUp(
        habit: Habit,
        request: SlipUpRequest,
        {
          today,
          plans,
          id = crypto.randomUUID(),
        }: { today: LocalDate; plans: readonly ObstaclePlan[]; id?: string },
      ): SlipUpResult {
        const parsed = SlipUpInputSchema.safeParse(request);
        if (!parsed.success) {
          const issues = parsed.error.issues.map((i) => ({
            path: i.path.map(String),
            message: i.message,
          }));
          return { ok: false, issues };
        }
        const plan = plans.find((p) => p.id === parsed.data.obstaclePlanId);
        const issues = slipUpIssues(habit, parsed.data, plan, today);
        if (issues.length > 0) return { ok: false, issues };
        const variables: LogSlipUpVariables = {
          id,
          input: parsed.data,
          createdAt: new Date().toISOString(),
          entryId: crypto.randomUUID(),
          name: habit.name,
        };
        enqueue(OutboxKind.LogSlipUp, variables);
        return { ok: true, input: parsed.data };
      },
    };
  }, [outbox]);
}
