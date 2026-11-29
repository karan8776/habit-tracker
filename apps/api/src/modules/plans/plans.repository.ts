import { Injectable } from '@nestjs/common';
import type { ObstaclePlan } from '@habit/shared';
import { isRecordNotFound } from '../../common/records/prisma-errors.js';
import type { ObstaclePlan as PlanRow } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { toPlanColumns } from './plans.mapper.js';

export type PlanChanges = Partial<
  Pick<PlanRow, 'category' | 'ifTrigger' | 'thenResponse' | 'active'>
>;

/** The `obstacle_plans` table. Every query is scoped by `userId`. */
@Injectable()
export class PlansRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The live (not deleted) plans, of every habit or one, oldest first. */
  list(userId: string, habitId?: string): Promise<PlanRow[]> {
    return this.prisma.obstaclePlan.findMany({
      where: { userId, deletedAt: null, ...(habitId && { habitId }) },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  /** One plan, deleted or not (the caller decides what a deleted plan means). */
  find(userId: string, id: string): Promise<PlanRow | null> {
    return this.prisma.obstaclePlan.findFirst({ where: { id, userId } });
  }

  /** Throws Prisma P2002 if the id is already taken (by this user or, unknowingly, another). */
  create(userId: string, plan: ObstaclePlan): Promise<PlanRow> {
    return this.prisma.obstaclePlan.create({
      data: { id: plan.id, userId, ...toPlanColumns(plan) },
    });
  }

  /**
   * Compare-and-swap: applies the changes and bumps the version, but only if the plan is still at
   * `version` and not deleted. Returns null if it isn't (another device changed it first).
   */
  async updateIfVersion(
    userId: string,
    id: string,
    version: number,
    changes: PlanChanges,
  ): Promise<PlanRow | null> {
    try {
      return await this.prisma.obstaclePlan.update({
        where: { id, userId, version, deletedAt: null },
        data: { ...changes, version: { increment: 1 } },
      });
    } catch (error) {
      if (isRecordNotFound(error)) return null;
      throw error;
    }
  }

  /** Soft delete: the row stays, so slip-ups that used the plan keep their link. */
  async softDelete(userId: string, id: string, now = new Date()): Promise<void> {
    await this.prisma.obstaclePlan.updateMany({
      where: { id, userId, deletedAt: null },
      data: { deletedAt: now, version: { increment: 1 } },
    });
  }
}
