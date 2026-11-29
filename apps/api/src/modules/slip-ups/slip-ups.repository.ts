import { Injectable } from '@nestjs/common';
import {
  EntryStatusSchema,
  type LocalDate,
  localDateToUtcMidnight,
  type ObstaclePlan,
  type SlipUp,
  slipUpCheckIn,
} from '@habit/shared';
import type { SlipUp as SlipUpRow } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { toEntryColumns } from '../entries/entries.mapper.js';
import { toPlanColumns } from '../plans/plans.mapper.js';

export interface SlipUpRange {
  from: LocalDate;
  /** Inclusive. No upper bound when left out. */
  to?: LocalDate;
  habitId?: string;
}

export interface LogSlipUp {
  slipUp: SlipUp;
  /** Count the slip in the plan's `timesUsed` (the plan was used). */
  countPlanUse: boolean;
  /** "Save as a new if-then plan": created in the same transaction. */
  newPlan?: ObstaclePlan;
}

/** The `slip_ups` table. Every query is scoped by `userId`. */
@Injectable()
export class SlipUpsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Oldest day first. */
  list(userId: string, { from, to, habitId }: SlipUpRange): Promise<SlipUpRow[]> {
    return this.prisma.slipUp.findMany({
      where: {
        userId,
        ...(habitId && { habitId }),
        date: {
          gte: localDateToUtcMidnight(from),
          ...(to && { lte: localDateToUtcMidnight(to) }),
        },
      },
      orderBy: [{ date: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  find(userId: string, id: string): Promise<SlipUpRow | null> {
    return this.prisma.slipUp.findFirst({ where: { id, userId } });
  }

  /**
   * Logs a slip in ONE transaction (docs/06-api-and-sync.md §2.6): the new plan (if any), the
   * slip-up, the day's check-in set to `missed` (unless it already is; its note is kept), and the
   * plan's `timesUsed`. Either all of it lands or none. The caller has checked the habit and the
   * plan. Throws Prisma P2002 if an id is taken (a racing retry, or another account's id), and
   * then nothing was written.
   */
  log(userId: string, { slipUp, countPlanUse, newPlan }: LogSlipUp): Promise<SlipUpRow> {
    const day = localDateToUtcMidnight(slipUp.date);
    const { habitId } = slipUp;
    return this.prisma.$transaction(async (tx) => {
      if (newPlan) {
        await tx.obstaclePlan.create({
          data: { id: newPlan.id, userId, ...toPlanColumns(newPlan) },
        });
      }
      const row = await tx.slipUp.create({
        data: {
          id: slipUp.id,
          userId,
          habitId,
          date: day,
          category: slipUp.category,
          whatHappened: slipUp.whatHappened,
          obstaclePlanId: slipUp.obstaclePlanId,
          planOutcome: slipUp.planOutcome,
          lawToStrengthen: slipUp.lawToStrengthen,
          recoveryAction: slipUp.recoveryAction,
          newPlanCreated: slipUp.newPlanCreated,
        },
      });

      const entry = await tx.habitEntry.findFirst({ where: { userId, habitId, date: day } });
      const checkIn = slipUpCheckIn(
        entry ? { status: EntryStatusSchema.parse(entry.status), note: entry.note } : undefined,
      );
      if (checkIn && entry) {
        await tx.habitEntry.update({
          where: { id: entry.id },
          data: { ...toEntryColumns(checkIn), version: { increment: 1 } },
        });
      } else if (checkIn) {
        // A check-in for the same day racing in from another device makes this fail (unique
        // index): the whole slip is rolled back and the caller tries again.
        await tx.habitEntry.create({
          data: { userId, habitId, date: day, ...toEntryColumns(checkIn) },
        });
      }

      if (countPlanUse && slipUp.obstaclePlanId) {
        // A counter, not an edit: the plan's version stays, so no edit of it conflicts.
        await tx.obstaclePlan.updateMany({
          where: { id: slipUp.obstaclePlanId, userId },
          data: { timesUsed: { increment: 1 } },
        });
      }
      return row;
    });
  }
}
