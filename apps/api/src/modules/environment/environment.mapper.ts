import {
  EnvironmentCueEffectSchema,
  type EnvironmentCue,
  type EnvironmentSpace,
  EnvironmentSpaceKindSchema,
  utcMidnightToLocalDate,
} from '@habit/shared';
import type {
  EnvironmentCue as EnvironmentCueRow,
  EnvironmentSpace as EnvironmentSpaceRow,
} from '../../generated/prisma/client.js';

export type EnvironmentSpaceWithCues = EnvironmentSpaceRow & { cues: EnvironmentCueRow[] };

/** The API view of a cue. Explicit fields only (no `userId`). */
export function toCueResponse(row: EnvironmentCueRow): EnvironmentCue {
  return {
    id: row.id,
    spaceId: row.spaceId,
    text: row.text,
    // CHECK constraints keep these in range (see the environment_audit migration).
    effect: EnvironmentCueEffectSchema.parse(row.effect),
    change: row.change,
    changeDoneOn: row.changeDoneOn ? utcMidnightToLocalDate(row.changeDoneOn) : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toSpaceResponse(row: EnvironmentSpaceWithCues): EnvironmentSpace {
  return {
    id: row.id,
    name: row.name,
    kind: EnvironmentSpaceKindSchema.parse(row.kind),
    sortOrder: row.sortOrder,
    cues: [...row.cues]
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id))
      .map(toCueResponse),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
