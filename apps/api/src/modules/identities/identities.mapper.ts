import { type Identity, IdentityStatusSchema } from '@habit/shared';
import type { Identity as IdentityRow } from '../../generated/prisma/client.js';

/** The API view of an identity. Explicit fields only (no `userId`). */
export function toIdentityResponse(row: IdentityRow): Identity {
  return {
    id: row.id,
    statement: row.statement,
    why: row.why,
    goal: row.goal,
    // A CHECK constraint keeps it in range (see the Phase 2 migration).
    status: IdentityStatusSchema.parse(row.status),
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
