import { type ScorecardItem, ScorecardRatingSchema } from '@habit/shared';
import type { ScorecardItem as ScorecardItemRow } from '../../generated/prisma/client.js';

/** The API view of a scorecard item. Explicit fields only (no `userId`). */
export function toScorecardItemResponse(row: ScorecardItemRow): ScorecardItem {
  return {
    id: row.id,
    behavior: row.behavior,
    timeOfDay: row.timeOfDay,
    // A CHECK constraint keeps it in range (see the scorecard migration).
    rating: ScorecardRatingSchema.parse(row.rating),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
