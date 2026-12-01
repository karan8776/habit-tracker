import type { HabitContract } from '@habit/shared';
import type { HabitContract as HabitContractRow } from '../../generated/prisma/client.js';

/** The API view of a habit contract. Explicit fields only (no `userId`). */
export function toContractResponse(row: HabitContractRow): HabitContract {
  return {
    habitId: row.habitId,
    commitment: row.commitment,
    consequence: row.consequence,
    partnerName: row.partnerName,
    signedAt: row.signedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
