import { Injectable } from '@nestjs/common';
import {
  addDays,
  CHECK_IN_IN_FUTURE,
  newSlipUp,
  planFromSlip,
  planWasUsed,
  SLIP_UP_LIST_DEFAULT_DAYS,
  type SlipPatterns,
  slipPatterns,
  type SlipUp,
  type SlipUpInput,
  slipUpIssues,
  type SlipUpListQuery,
  toLocalDate,
} from '@habit/shared';
import {
  archivedConflict,
  assertNotInFuture,
  recordNotFound,
  ruleViolation,
} from '../../common/records/errors.js';
import { isUniqueViolation } from '../../common/records/prisma-errors.js';
import { toHabitResponse } from '../habits/habits.mapper.js';
import { HabitsRepository } from '../habits/habits.repository.js';
import type { CreateResult } from '../identities/identities.service.js';
import { PlansRepository } from '../plans/plans.repository.js';
import { toSlipUpResponse } from './slip-ups.mapper.js';
import { SlipUpsRepository } from './slip-ups.repository.js';

/** Logging retries this many times if a racing request (a retry, another device) gets in first. */
const MAX_ATTEMPTS = 3;

/**
 * Slip-ups of the signed-in user (Module 3). A slip is logged once (`PUT` with the client's id,
 * idempotent), in one transaction with its consequences; the rules are the shared ones
 * (`slipUpIssues`, `slipUpCheckIn`), so the web app's optimistic update matches.
 */
@Injectable()
export class SlipUpsService {
  constructor(
    private readonly slipUps: SlipUpsRepository,
    private readonly habits: HabitsRepository,
    private readonly plans: PlansRepository,
  ) {}

  /** `GET /slip-ups`: oldest first. Without `from`, the last 90 days (counted in UTC). */
  async list(userId: string, query: SlipUpListQuery, now = new Date()): Promise<SlipUp[]> {
    if (query.habitId !== undefined && !(await this.habits.exists(userId, query.habitId))) {
      throw recordNotFound('Habit');
    }
    const from = query.from ?? addDays(toLocalDate(now, 'UTC'), -SLIP_UP_LIST_DEFAULT_DAYS);
    const rows = await this.slipUps.list(userId, { from, to: query.to, habitId: query.habitId });
    return rows.map(toSlipUpResponse);
  }

  /** `GET /slip-ups/patterns`: the shared `slipPatterns()` over the same range as the list. */
  async patterns(userId: string, query: SlipUpListQuery, now = new Date()): Promise<SlipPatterns> {
    return slipPatterns(await this.list(userId, query, now));
  }

  /**
   * `PUT /slip-ups/:id`. Idempotent: if this user already logged the slip, it is returned as it
   * is (and nothing happens twice). An archived habit can't get one ("archive wins").
   */
  async log(
    userId: string,
    id: string,
    input: SlipUpInput,
    now = new Date(),
  ): Promise<CreateResult<SlipUp>> {
    assertNotInFuture(input.date, { path: ['date'], message: CHECK_IN_IN_FUTURE }, now);

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      const existing = await this.slipUps.find(userId, id);
      if (existing) return { record: toSlipUpResponse(existing), created: false };

      const habitRow = await this.habits.find(userId, input.habitId);
      if (!habitRow) throw recordNotFound('Habit');
      const habit = toHabitResponse(habitRow);
      if (habit.status === 'archived') throw archivedConflict('habit', habit);

      const plan = input.obstaclePlanId
        ? ((await this.plans.find(userId, input.obstaclePlanId)) ?? undefined)
        : undefined;
      const issues = slipUpIssues(habit, input, plan);
      if (issues.length > 0) throw ruleViolation(issues);

      // A new plan with an id the user already has: an earlier attempt made it. Link it only.
      const planExists = input.newPlan
        ? (await this.plans.find(userId, input.newPlan.id)) !== null
        : false;
      const at = { now: now.toISOString() };
      try {
        const row = await this.slipUps.log(userId, {
          slipUp: newSlipUp(id, input, at),
          countPlanUse: planWasUsed(input.planOutcome),
          ...(input.newPlan &&
            !planExists && { newPlan: planFromSlip(habit.id, input.newPlan, at) }),
        });
        return { record: toSlipUpResponse(row), created: true };
      } catch (error) {
        if (!isUniqueViolation(error)) throw error;
        // Rolled back. Another request got in first (a retry, or a check-in for that day from
        // another device): look again. An id that belongs to another account is never revealed.
      }
    }
    throw recordNotFound('Slip-up');
  }
}
