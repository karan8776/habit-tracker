import { compareLocalDates, type LocalDate } from '../dates.js';
import type { Habit, RuleIssue } from '../designer/schemas.js';
import { CHECK_IN_BEFORE_START, CHECK_IN_IN_FUTURE } from '../tracker/check-in.js';
import type { EntryInput } from '../tracker/schemas.js';
import type {
  NewPlan,
  ObstaclePlan,
  ObstaclePlanInput,
  ObstaclePlanPatch,
  SlipUp,
  SlipUpInput,
} from './schemas.js';

/*
 * The rules of if-then plans and slip-ups (docs/modules/03-slip-up-planner.md §3–4). Pure
 * functions: the API applies them in its transaction, and the web app runs the very same ones for
 * its optimistic updates, so the screen shows what the server will store. Like the habit changes,
 * they return the SAME object when nothing changes, so callers can skip a write.
 */

export const UNKNOWN_PLAN = 'This isn’t one of this habit’s if-then plans';
export const NEW_PLAN_SAME_ID = 'The new plan needs its own id';

/**
 * Rules that need the habit and the plan the slip names (the request's shape is checked by
 * `SlipUpInputSchema`): a slip is on or after the habit's start, never in the future (pass `today`,
 * the device's date; the API checks that bound separately), and its plan belongs to the same habit.
 * `plan` is the named plan if it was found, deleted or not: a plan deleted on another device while
 * this slip waited offline is still the one the user picked.
 */
export function slipUpIssues(
  habit: Pick<Habit, 'id' | 'startDate'>,
  input: Pick<SlipUpInput, 'date' | 'obstaclePlanId' | 'newPlan'>,
  plan: Pick<ObstaclePlan, 'habitId'> | undefined,
  today?: LocalDate,
): RuleIssue[] {
  const issues: RuleIssue[] = [];
  if (compareLocalDates(input.date, habit.startDate) < 0) {
    issues.push({ path: ['date'], message: CHECK_IN_BEFORE_START });
  } else if (today !== undefined && compareLocalDates(input.date, today) > 0) {
    issues.push({ path: ['date'], message: CHECK_IN_IN_FUTURE });
  }
  if (input.obstaclePlanId !== null && plan?.habitId !== habit.id) {
    issues.push({ path: ['obstaclePlanId'], message: UNKNOWN_PLAN });
  }
  if (input.newPlan !== null && input.newPlan.id === input.obstaclePlanId) {
    issues.push({ path: ['newPlan', 'id'], message: NEW_PLAN_SAME_ID });
  }
  return issues;
}

/**
 * The day's check-in once a slip is logged: `missed`, keeping the note (§3.2 "set the day's entry
 * to missed if it isn't already"). Undefined when it already says missed: nothing to write.
 */
export function slipUpCheckIn(
  existing: Pick<EntryInput, 'status' | 'note'> | undefined,
): EntryInput | undefined {
  if (existing?.status === 'missed') return undefined;
  return { status: 'missed', value: null, note: existing?.note ?? null, skipReason: null };
}

/** Server-managed fields of a new record, given by the caller. */
export interface NewRecordMeta {
  /** ISO timestamp: both `createdAt` and `updatedAt`. */
  now: string;
}

/** A new if-then plan: never used yet, version 1. */
export function newObstaclePlan(
  id: string,
  input: ObstaclePlanInput,
  { now }: NewRecordMeta,
): ObstaclePlan {
  return {
    id,
    habitId: input.habitId,
    category: input.category,
    ifTrigger: input.ifTrigger,
    thenResponse: input.thenResponse,
    timesUsed: 0,
    active: input.active,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
}

/** The plan a slip asks to create ("Save as a new if-then plan"), for the slip's habit. */
export function planFromSlip(habitId: string, newPlan: NewPlan, meta: NewRecordMeta): ObstaclePlan {
  const { id, ...fields } = newPlan;
  return newObstaclePlan(id, { habitId, ...fields, active: true }, meta);
}

/** A new slip-up record. */
export function newSlipUp(id: string, input: SlipUpInput, { now }: NewRecordMeta): SlipUp {
  return {
    id,
    habitId: input.habitId,
    date: input.date,
    category: input.category,
    whatHappened: input.whatHappened,
    obstaclePlanId: input.obstaclePlanId,
    planOutcome: input.planOutcome,
    lawToStrengthen: input.lawToStrengthen,
    recoveryAction: input.recoveryAction,
    newPlanCreated: input.newPlan?.id ?? null,
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * A plan with a PATCH applied (the version is the caller's: the server bumps it, the web app's
 * optimistic update uses `max(current, base + 1)`). The same object when nothing changes.
 */
export function applyPlanChanges(plan: ObstaclePlan, patch: ObstaclePlanPatch): ObstaclePlan {
  const next: ObstaclePlan = {
    ...plan,
    category: patch.category ?? plan.category,
    ifTrigger: patch.ifTrigger ?? plan.ifTrigger,
    thenResponse: patch.thenResponse ?? plan.thenResponse,
    active: patch.active ?? plan.active,
  };
  const changed =
    next.category !== plan.category ||
    next.ifTrigger !== plan.ifTrigger ||
    next.thenResponse !== plan.thenResponse ||
    next.active !== plan.active;
  return changed ? next : plan;
}

/** Plans in display order: active first, then oldest first. */
export function sortPlans<T extends Pick<ObstaclePlan, 'active' | 'createdAt' | 'id'>>(
  plans: readonly T[],
): T[] {
  return [...plans].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      a.createdAt.localeCompare(b.createdAt) ||
      a.id.localeCompare(b.id),
  );
}

/** Slip-ups in log order: the newest day first, then the latest logged. */
export function sortSlipUps<T extends Pick<SlipUp, 'date' | 'createdAt' | 'id'>>(
  slipUps: readonly T[],
): T[] {
  return [...slipUps].sort(
    (a, b) =>
      compareLocalDates(b.date, a.date) ||
      b.createdAt.localeCompare(a.createdAt) ||
      b.id.localeCompare(a.id),
  );
}

/**
 * The recovery action to show on the never-miss-twice banner (§3.3): the latest slip logged for
 * this habit on or after `since` (the first day of the missed period). Undefined if there is none.
 */
export function latestRecovery<T extends Pick<SlipUp, 'habitId' | 'date' | 'createdAt' | 'id'>>(
  slipUps: readonly T[],
  habitId: string,
  since: LocalDate,
): T | undefined {
  return sortSlipUps(
    slipUps.filter((s) => s.habitId === habitId && compareLocalDates(s.date, since) >= 0),
  )[0];
}
