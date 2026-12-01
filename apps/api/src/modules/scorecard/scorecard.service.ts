import { Injectable } from '@nestjs/common';
import {
  SCORECARD_MAX_ITEMS,
  type ScorecardItem,
  type ScorecardItemInput,
  type ScorecardItemPatch,
} from '@habit/shared';
import { recordNotFound, ruleViolation } from '../../common/records/errors.js';
import { isUniqueViolation } from '../../common/records/prisma-errors.js';
import type { CreateResult } from '../identities/identities.service.js';
import { toScorecardItemResponse } from './scorecard.mapper.js';
import { type ScorecardChanges, ScorecardRepository } from './scorecard.repository.js';

/** The user's Habits Scorecard: an awareness list of daily behaviours rated + / − / =. */
@Injectable()
export class ScorecardService {
  constructor(private readonly scorecard: ScorecardRepository) {}

  async list(userId: string): Promise<ScorecardItem[]> {
    return (await this.scorecard.list(userId)).map(toScorecardItemResponse);
  }

  /** Idempotent create (client-generated id): a repeated id returns the existing item. */
  async create(
    userId: string,
    id: string,
    input: ScorecardItemInput,
  ): Promise<CreateResult<ScorecardItem>> {
    const existing = await this.scorecard.find(userId, id);
    if (existing) return { record: toScorecardItemResponse(existing), created: false };

    if ((await this.scorecard.count(userId)) >= SCORECARD_MAX_ITEMS) {
      throw ruleViolation([
        {
          path: ['behavior'],
          message: `A scorecard holds up to ${SCORECARD_MAX_ITEMS} behaviours`,
        },
      ]);
    }

    try {
      return {
        record: toScorecardItemResponse(await this.scorecard.create(userId, id, input)),
        created: true,
      };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // A racing retry, or an id that belongs to another user (never revealed: 404).
      const row = await this.scorecard.find(userId, id);
      if (!row) throw recordNotFound('Scorecard item');
      return { record: toScorecardItemResponse(row), created: false };
    }
  }

  async update(userId: string, id: string, patch: ScorecardItemPatch): Promise<ScorecardItem> {
    const changes: ScorecardChanges = {
      ...(patch.behavior !== undefined && { behavior: patch.behavior }),
      ...(patch.timeOfDay !== undefined && { timeOfDay: patch.timeOfDay }),
      ...(patch.rating !== undefined && { rating: patch.rating }),
    };
    const row = await this.scorecard.update(userId, id, changes);
    if (!row) throw recordNotFound('Scorecard item');
    return toScorecardItemResponse(row);
  }

  /** Deleting is final, and repeating it is a 404 like any missing record. */
  async remove(userId: string, id: string): Promise<void> {
    if (!(await this.scorecard.delete(userId, id))) throw recordNotFound('Scorecard item');
  }
}
