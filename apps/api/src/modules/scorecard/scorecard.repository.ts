import { Injectable } from '@nestjs/common';
import type { ScorecardItemInput, ScorecardRating } from '@habit/shared';
import { isRecordNotFound } from '../../common/records/prisma-errors.js';
import type { ScorecardItem } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

export type ScorecardChanges = Partial<{
  behavior: string;
  timeOfDay: string | null;
  rating: ScorecardRating;
}>;

/** The `scorecard_items` table. Every query is scoped by `userId`. */
@Injectable()
export class ScorecardRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string): Promise<ScorecardItem[]> {
    return this.prisma.scorecardItem.findMany({
      where: { userId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  find(userId: string, id: string): Promise<ScorecardItem | null> {
    return this.prisma.scorecardItem.findFirst({ where: { id, userId } });
  }

  count(userId: string): Promise<number> {
    return this.prisma.scorecardItem.count({ where: { userId } });
  }

  /** Throws Prisma P2002 if the id is already taken. */
  create(userId: string, id: string, input: ScorecardItemInput): Promise<ScorecardItem> {
    return this.prisma.scorecardItem.create({
      data: {
        id,
        userId,
        behavior: input.behavior,
        timeOfDay: input.timeOfDay,
        rating: input.rating,
      },
    });
  }

  /** Null if the item doesn't exist (or isn't this user's). */
  async update(
    userId: string,
    id: string,
    changes: ScorecardChanges,
  ): Promise<ScorecardItem | null> {
    try {
      return await this.prisma.scorecardItem.update({ where: { id, userId }, data: changes });
    } catch (error) {
      if (isRecordNotFound(error)) return null;
      throw error;
    }
  }

  /** True if an item was deleted. */
  async delete(userId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.scorecardItem.deleteMany({ where: { id, userId } });
    return count > 0;
  }
}
