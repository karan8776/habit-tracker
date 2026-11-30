import { Injectable } from '@nestjs/common';
import { localDateToUtcMidnight, type LocalDate } from '@habit/shared';
import { isRecordNotFound } from '../../common/records/prisma-errors.js';
import type { Prisma, WeeklyReview as ReviewRow } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { toHabitColumns } from '../habits/habits.mapper.js';

export interface DraftColumns {
  reflection: Prisma.InputJsonValue;
  decisions: Prisma.InputJsonValue;
  focusNextWeek: string;
  weekRating: number | null;
}

export interface CompleteColumns extends DraftColumns {
  habitStats: Prisma.InputJsonValue;
  identityVotes: Prisma.InputJsonValue;
  completedAt: Date;
}

export interface HabitPatch {
  id: string;
  /** Already-encoded habit columns (`toHabitColumns`), ready to write as-is. */
  columns: ReturnType<typeof toHabitColumns>;
}

/** The `weekly_reviews` table. Every query is scoped by `userId`. */
@Injectable()
export class ReviewsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Newest first. `cursor`: strictly before this `weekStart` (keyset pagination). */
  list(
    userId: string,
    { limit, cursor }: { limit: number; cursor?: LocalDate },
  ): Promise<ReviewRow[]> {
    return this.prisma.weeklyReview.findMany({
      where: {
        userId,
        ...(cursor && { weekStart: { lt: localDateToUtcMidnight(cursor) } }),
      },
      orderBy: [{ weekStart: 'desc' }],
      take: limit,
    });
  }

  find(userId: string, weekStart: LocalDate): Promise<ReviewRow | null> {
    return this.prisma.weeklyReview.findFirst({
      where: { userId, weekStart: localDateToUtcMidnight(weekStart) },
    });
  }

  /** Throws Prisma P2002 if the user already has a review for this week (a racing retry). */
  create(userId: string, weekStart: LocalDate, columns: DraftColumns): Promise<ReviewRow> {
    return this.prisma.weeklyReview.create({
      data: { userId, weekStart: localDateToUtcMidnight(weekStart), ...columns },
    });
  }

  /**
   * Compare-and-swap, like every other edit (`If-Match`): writes the draft and bumps the version,
   * but only if the row is still at `version` and still a draft. Returns null otherwise.
   */
  async updateDraftIfVersion(
    userId: string,
    id: string,
    version: number,
    columns: DraftColumns,
  ): Promise<ReviewRow | null> {
    try {
      return await this.prisma.weeklyReview.update({
        where: { id, userId, version, status: 'draft' },
        data: { ...columns, version: { increment: 1 } },
      });
    } catch (error) {
      if (isRecordNotFound(error)) return null;
      throw error;
    }
  }

  /**
   * `POST .../complete` in ONE transaction (docs/06-api-and-sync.md §2.7): freezes the review
   * (status, the snapshot, the decisions, `completedAt`) and writes every habit a decision
   * touched. Either all of it lands or none. Returns null if the review changed first (version) or
   * was already completed; the caller re-reads to report which.
   */
  async complete(
    userId: string,
    id: string,
    version: number,
    reviewColumns: CompleteColumns,
    habitPatches: readonly HabitPatch[],
  ): Promise<ReviewRow | null> {
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.weeklyReview.updateMany({
        where: { id, userId, version, status: 'draft' },
        data: { ...reviewColumns, status: 'completed', version: { increment: 1 } },
      });
      if (updated.count === 0) return null;

      for (const patch of habitPatches) {
        await tx.habit.updateMany({
          where: { id: patch.id, userId },
          data: { ...patch.columns, version: { increment: 1 } },
        });
      }
      return tx.weeklyReview.findFirstOrThrow({ where: { id, userId } });
    });
  }
}
