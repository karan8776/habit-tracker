import { Injectable } from '@nestjs/common';
import type { SyncCollection } from '@habit/shared';
import { PrismaService } from '../../prisma/prisma.service.js';

/**
 * Reads everything `GET /sync/pull` sends, in one REPEATABLE READ transaction so every collection
 * comes from the same moment. Every query is scoped by `userId`. `since` null reads everything.
 */
@Injectable()
export class SyncRepository {
  constructor(private readonly prisma: PrismaService) {}

  read(userId: string, since: Date | null) {
    const changed = { userId, ...(since && { updatedAt: { gte: since } }) };
    return this.prisma.$transaction(
      async (tx) => {
        const [settings, identities, habits, entries, plans, slipUps, reviews] = await Promise.all([
          tx.settings.findFirst({ where: changed }),
          tx.identity.findMany({ where: changed }),
          tx.habit.findMany({ where: changed }),
          tx.habitEntry.findMany({ where: changed }),
          // A full pull has only live plans; a delta also has the ones deleted since (as deletions).
          tx.obstaclePlan.findMany({ where: since ? changed : { ...changed, deletedAt: null } }),
          tx.slipUp.findMany({ where: changed }),
          tx.weeklyReview.findMany({ where: changed }),
        ]);
        const [periodicReviews, scorecard, contracts, spaces, cues, tombstones] = await Promise.all(
          [
            tx.periodicReview.findMany({ where: changed }),
            tx.scorecardItem.findMany({ where: changed }),
            tx.habitContract.findMany({ where: changed }),
            tx.environmentSpace.findMany({ where: changed }),
            tx.environmentCue.findMany({ where: changed }),
            since
              ? tx.syncTombstone.findMany({
                  where: { userId, deletedAt: { gte: since } },
                  select: { collection: true, key: true },
                })
              : Promise.resolve([]),
          ],
        );
        return {
          settings,
          identities,
          habits,
          entries,
          plans,
          slipUps,
          reviews,
          periodicReviews,
          scorecard,
          contracts,
          spaces,
          cues,
          tombstones: tombstones as { collection: SyncCollection; key: string }[],
        };
      },
      { isolationLevel: 'RepeatableRead' },
    );
  }

  /** Forgets this user's deletions from before `before` (a device that old gets everything). */
  async pruneTombstones(userId: string, before: Date): Promise<void> {
    await this.prisma.syncTombstone.deleteMany({ where: { userId, deletedAt: { lt: before } } });
  }
}
