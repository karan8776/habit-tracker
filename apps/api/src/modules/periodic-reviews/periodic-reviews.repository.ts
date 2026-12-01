import { Injectable } from '@nestjs/common';
import type { Prisma, PeriodicReview } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

/** The `periodic_reviews` table. Every query is scoped by `userId`. */
@Injectable()
export class PeriodicReviewsRepository {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string): Promise<PeriodicReview[]> {
    return this.prisma.periodicReview.findMany({
      where: { userId },
      orderBy: [{ period: 'desc' }, { kind: 'asc' }],
    });
  }

  find(userId: string, kind: string, period: string): Promise<PeriodicReview | null> {
    return this.prisma.periodicReview.findUnique({
      where: { userId_kind_period: { userId, kind, period } },
    });
  }

  /** Create the draft or replace its reflection. */
  saveDraft(
    userId: string,
    kind: string,
    period: string,
    reflection: Prisma.InputJsonValue,
  ): Promise<PeriodicReview> {
    return this.prisma.periodicReview.upsert({
      where: { userId_kind_period: { userId, kind, period } },
      create: { userId, kind, period, reflection },
      update: { reflection },
    });
  }

  /** Freeze the review. Null if it was completed first by a racing request. */
  async complete(
    userId: string,
    kind: string,
    period: string,
    reflection: Prisma.InputJsonValue,
    stats: Prisma.InputJsonValue,
  ): Promise<PeriodicReview | null> {
    const data = { status: 'completed', reflection, stats, completedAt: new Date() };
    const { count } = await this.prisma.periodicReview.updateMany({
      where: { userId, kind, period, status: 'draft' },
      data,
    });
    if (count > 0) return this.find(userId, kind, period);
    if (await this.find(userId, kind, period)) return null;
    return this.prisma.periodicReview.create({ data: { userId, kind, period, ...data } });
  }
}
