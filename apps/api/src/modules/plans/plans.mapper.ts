import {
  type ExportedPlan,
  type ObstaclePlan,
  type ObstaclePlanInput,
  SlipCategorySchema,
} from '@habit/shared';
import type { ObstaclePlan as PlanRow } from '../../generated/prisma/client.js';

/** The API view of an if-then plan. Explicit fields only (no `userId`, no `deletedAt`). */
export function toPlanResponse(row: PlanRow): ObstaclePlan {
  return {
    id: row.id,
    habitId: row.habitId,
    // A CHECK constraint keeps it in range (see the Phase 4 migration).
    category: SlipCategorySchema.parse(row.category),
    ifTrigger: row.ifTrigger,
    thenResponse: row.thenResponse,
    timesUsed: row.timesUsed,
    active: row.active,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** A plan in an export file: deleted ones too, so the slip-ups that used them stay linked. */
export function toExportedPlan(row: PlanRow): ExportedPlan {
  return { ...toPlanResponse(row), deletedAt: row.deletedAt?.toISOString() ?? null };
}

/** The columns a create writes. Server-managed ones (version, timestamps) are left out. */
export function toPlanColumns(plan: ObstaclePlanInput) {
  return {
    habitId: plan.habitId,
    category: plan.category,
    ifTrigger: plan.ifTrigger,
    thenResponse: plan.thenResponse,
    active: plan.active,
  };
}
