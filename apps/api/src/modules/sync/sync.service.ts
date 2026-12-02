import { Injectable } from '@nestjs/common';
import {
  SYNC_COLLECTIONS,
  SYNC_CURSOR_OVERLAP_MS,
  SYNC_TOMBSTONE_RETENTION_DAYS,
  type SyncPullResponse,
  type SyncSpace,
} from '@habit/shared';
import { toContractResponse } from '../contracts/contracts.mapper.js';
import { toEntryResponse } from '../entries/entries.mapper.js';
import { toCueResponse, toSpaceResponse } from '../environment/environment.mapper.js';
import { toHabitResponse } from '../habits/habits.mapper.js';
import { toIdentityResponse } from '../identities/identities.mapper.js';
import { toSavedResponse } from '../periodic-reviews/periodic-reviews.mapper.js';
import { toPlanResponse } from '../plans/plans.mapper.js';
import { toReviewResponse } from '../reviews/reviews.mapper.js';
import { toScorecardItemResponse } from '../scorecard/scorecard.mapper.js';
import { toSlipUpResponse } from '../slip-ups/slip-ups.mapper.js';
import { toSettingsResponse } from '../users/users.mapper.js';
import { SyncRepository } from './sync.repository.js';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * `GET /sync/pull` (docs/06-api-and-sync.md §5): every record changed since the cursor, plus the
 * keys of the ones deleted since, in the same shapes as the list endpoints. The records are mapped
 * by each module's own mapper, so a pull and a list never disagree.
 */
@Injectable()
export class SyncService {
  constructor(private readonly repository: SyncRepository) {}

  async pull(
    userId: string,
    cursor: string | undefined,
    now = new Date(),
  ): Promise<SyncPullResponse> {
    const oldestKept = new Date(now.getTime() - SYNC_TOMBSTONE_RETENTION_DAYS * DAY_MS);
    const requested = cursor ? new Date(cursor) : null;
    // Deletions older than the retention are forgotten, and a cursor from the future can't be
    // trusted: both get everything again.
    const since = requested && requested >= oldestKept && requested <= now ? requested : null;

    await this.repository.pruneTombstones(userId, oldestKept);
    const rows = await this.repository.read(userId, since);

    const deleted = Object.fromEntries(SYNC_COLLECTIONS.map((name) => [name, [] as string[]]));
    for (const { collection, key } of rows.tombstones) deleted[collection]?.push(key);
    const live = rows.plans.filter((plan) => plan.deletedAt === null);
    deleted['plans']!.push(
      ...rows.plans.filter((plan) => plan.deletedAt !== null).map((p) => p.id),
    );

    const changes = <T>(name: string, changed: T[]) => ({ changed, deleted: deleted[name]! });
    return {
      cursor: new Date(now.getTime() - SYNC_CURSOR_OVERLAP_MS).toISOString(),
      full: since === null,
      settings: rows.settings ? toSettingsResponse(rows.settings) : null,
      identities: changes('identities', rows.identities.map(toIdentityResponse)),
      habits: changes('habits', rows.habits.map(toHabitResponse)),
      entries: changes('entries', rows.entries.map(toEntryResponse)),
      plans: changes('plans', live.map(toPlanResponse)),
      slipUps: changes('slipUps', rows.slipUps.map(toSlipUpResponse)),
      reviews: changes('reviews', rows.reviews.map(toReviewResponse)),
      periodicReviews: changes('periodicReviews', rows.periodicReviews.map(toSavedResponse)),
      scorecard: changes('scorecard', rows.scorecard.map(toScorecardItemResponse)),
      contracts: changes('contracts', rows.contracts.map(toContractResponse)),
      spaces: changes(
        'spaces',
        rows.spaces.map((row): SyncSpace => {
          const { cues: _cues, ...space } = toSpaceResponse({ ...row, cues: [] });
          return space;
        }),
      ),
      cues: changes('cues', rows.cues.map(toCueResponse)),
    };
  }
}
