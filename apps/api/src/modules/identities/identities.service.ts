import { Injectable } from '@nestjs/common';
import type { Identity, IdentityInput, IdentityPatch, IdentityStatus } from '@habit/shared';
import { archivedConflict, recordNotFound, versionConflict } from '../../common/records/errors.js';
import { isUniqueViolation } from '../../common/records/prisma-errors.js';
import { type IdentityChanges, IdentitiesRepository } from './identities.repository.js';
import { toIdentityResponse } from './identities.mapper.js';

const WHAT = 'identity';
/** Status changes retry this many times if another device changes the record at the same moment. */
const MAX_ATTEMPTS = 3;

export interface CreateResult<T> {
  record: T;
  /** False when the record already existed: the request was a retry of an earlier create. */
  created: boolean;
}

/** Identities ("I am someone who…") of the signed-in user (Module 1, HD-1). */
@Injectable()
export class IdentitiesService {
  constructor(private readonly identities: IdentitiesRepository) {}

  async list(userId: string, status?: IdentityStatus): Promise<Identity[]> {
    return (await this.identities.list(userId, status)).map(toIdentityResponse);
  }

  async get(userId: string, id: string): Promise<Identity> {
    const row = await this.identities.find(userId, id);
    if (!row) throw recordNotFound('Identity');
    return toIdentityResponse(row);
  }

  /**
   * Idempotent create (`PUT /identities/:id`, client-generated id): if this user already has an
   * identity with this id, the request is a retry and the identity is returned unchanged.
   */
  async create(userId: string, id: string, input: IdentityInput): Promise<CreateResult<Identity>> {
    const existing = await this.identities.find(userId, id);
    if (existing) return { record: toIdentityResponse(existing), created: false };

    try {
      const row = await this.identities.create(userId, id, {
        statement: input.statement,
        why: input.why ?? null,
        goal: input.goal ?? null,
      });
      return { record: toIdentityResponse(row), created: true };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // Two retries raced, or the id belongs to another user (never revealed: 404).
      return { record: await this.get(userId, id), created: false };
    }
  }

  /** `PATCH` with `If-Match`: 409 if another device changed it since, or if it is archived. */
  async update(
    userId: string,
    id: string,
    version: number,
    patch: IdentityPatch,
  ): Promise<Identity> {
    const current = await this.get(userId, id);
    if (current.status === 'archived') throw archivedConflict(WHAT, current);
    if (current.version !== version) throw versionConflict(WHAT, current);

    const changes: IdentityChanges = {
      ...(patch.statement !== undefined && { statement: patch.statement }),
      ...(patch.why !== undefined && { why: patch.why }),
      ...(patch.goal !== undefined && { goal: patch.goal }),
    };
    const unchanged = Object.entries(changes).every(
      ([key, value]) => current[key as keyof IdentityChanges] === value,
    );
    if (unchanged) return current;

    const saved = await this.identities.updateIfVersion(userId, id, version, changes);
    if (saved) return toIdentityResponse(saved);
    throw versionConflict(WHAT, await this.get(userId, id));
  }

  /** Archive / restore. Idempotent, and doesn't need If-Match. Linked habits keep their link. */
  async setStatus(userId: string, id: string, status: IdentityStatus): Promise<Identity> {
    for (let attempt = 1; ; attempt++) {
      const current = await this.get(userId, id);
      if (current.status === status) return current;
      const saved = await this.identities.updateIfVersion(userId, id, current.version, { status });
      if (saved) return toIdentityResponse(saved);
      if (attempt >= MAX_ATTEMPTS) throw versionConflict(WHAT, await this.get(userId, id));
    }
  }
}
