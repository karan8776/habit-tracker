import {
  LawSchema,
  PlanOutcomeSchema,
  SlipCategorySchema,
  type SlipUp,
  utcMidnightToLocalDate,
} from '@habit/shared';
import type { SlipUp as SlipUpRow } from '../../generated/prisma/client.js';

/** The API view of a slip-up. Explicit fields only (no `userId`). */
export function toSlipUpResponse(row: SlipUpRow): SlipUp {
  return {
    id: row.id,
    habitId: row.habitId,
    date: utcMidnightToLocalDate(row.date),
    // CHECK constraints keep these in range (see the Phase 4 migration).
    category: SlipCategorySchema.parse(row.category),
    whatHappened: row.whatHappened,
    obstaclePlanId: row.obstaclePlanId,
    planOutcome: PlanOutcomeSchema.parse(row.planOutcome),
    lawToStrengthen: row.lawToStrengthen === null ? null : LawSchema.parse(row.lawToStrengthen),
    recoveryAction: row.recoveryAction,
    newPlanCreated: row.newPlanCreated,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
