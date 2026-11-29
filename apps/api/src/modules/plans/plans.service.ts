import { Injectable, NotFoundException } from '@nestjs/common';
import {
  applyPlanChanges,
  ErrorCode,
  newObstaclePlan,
  type ObstaclePlan,
  type ObstaclePlanInput,
  type ObstaclePlanPatch,
} from '@habit/shared';
import { archivedConflict, recordNotFound, versionConflict } from '../../common/records/errors.js';
import { isUniqueViolation } from '../../common/records/prisma-errors.js';
import type { ObstaclePlan as PlanRow } from '../../generated/prisma/client.js';
import { toHabitResponse } from '../habits/habits.mapper.js';
import { HabitsRepository } from '../habits/habits.repository.js';
import type { CreateResult } from '../identities/identities.service.js';
import { toPlanResponse } from './plans.mapper.js';
import { PlansRepository } from './plans.repository.js';

const WHAT = 'if-then plan';

/** A plan that was deleted (maybe on another device): it can't be changed any more. */
const planDeleted = () =>
  new NotFoundException({ code: ErrorCode.NotFound, message: 'This if-then plan was deleted.' });

/**
 * If-then plans of the signed-in user (Module 3, SP-1). Plans belong to a habit: an archived
 * habit's plans can't change ("archive wins"). Edits use optimistic concurrency (`If-Match`), and
 * deleting is a soft delete, so the slip-ups that used a plan keep pointing at it.
 */
@Injectable()
export class PlansService {
  constructor(
    private readonly plans: PlansRepository,
    private readonly habits: HabitsRepository,
  ) {}

  /** Every live plan, or one habit's (`404` if the habit isn't the user's). */
  async list(userId: string, habitId?: string): Promise<ObstaclePlan[]> {
    if (habitId !== undefined && !(await this.habits.exists(userId, habitId))) {
      throw recordNotFound('Habit');
    }
    return (await this.plans.list(userId, habitId)).map(toPlanResponse);
  }

  /**
   * Idempotent create (`PUT /plans/:id`, client-generated id): if this user already has the plan,
   * the request is a retry and it is returned unchanged.
   */
  async create(
    userId: string,
    id: string,
    input: ObstaclePlanInput,
  ): Promise<CreateResult<ObstaclePlan>> {
    const existing = await this.plans.find(userId, id);
    if (existing) return { record: this.live(existing), created: false };

    await this.assertWritableHabit(userId, input.habitId);
    const plan = newObstaclePlan(id, input, { now: new Date().toISOString() });
    try {
      return { record: toPlanResponse(await this.plans.create(userId, plan)), created: true };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Two retries raced, or the id belongs to another user (never revealed: 404).
      return { record: this.live(await this.findRow(userId, id)), created: false };
    }
  }

  /** `PATCH` with `If-Match`: 409 if another device changed it since, or its habit is archived. */
  async update(
    userId: string,
    id: string,
    version: number,
    patch: ObstaclePlanPatch,
  ): Promise<ObstaclePlan> {
    const current = this.live(await this.findRow(userId, id));
    await this.assertWritableHabit(userId, current.habitId);
    if (current.version !== version) throw versionConflict(WHAT, current);

    const next = applyPlanChanges(current, patch);
    if (next === current) return current;
    const { category, ifTrigger, thenResponse, active } = next;
    const saved = await this.plans.updateIfVersion(userId, id, version, {
      category,
      ifTrigger,
      thenResponse,
      active,
    });
    if (saved) return toPlanResponse(saved);
    throw versionConflict(WHAT, this.live(await this.findRow(userId, id)));
  }

  /** `DELETE` (soft). Idempotent: deleting a deleted plan is fine too. */
  async remove(userId: string, id: string): Promise<void> {
    const row = await this.findRow(userId, id);
    if (row.deletedAt) return;
    await this.assertWritableHabit(userId, row.habitId);
    await this.plans.softDelete(userId, id);
  }

  private async findRow(userId: string, id: string): Promise<PlanRow> {
    const row = await this.plans.find(userId, id);
    if (!row) throw recordNotFound('If-then plan');
    return row;
  }

  private live(row: PlanRow): ObstaclePlan {
    if (row.deletedAt) throw planDeleted();
    return toPlanResponse(row);
  }

  /** The habit is the user's (404 otherwise) and not archived (409 ARCHIVED with the habit). */
  private async assertWritableHabit(userId: string, habitId: string): Promise<void> {
    const row = await this.habits.find(userId, habitId);
    if (!row) throw recordNotFound('Habit');
    const habit = toHabitResponse(row);
    if (habit.status === 'archived') throw archivedConflict('habit', habit);
  }
}
