import { Injectable } from '@nestjs/common';
import {
  ENVIRONMENT_MAX_CUES_PER_SPACE,
  ENVIRONMENT_MAX_SPACES,
  type EnvironmentCue,
  type EnvironmentCueInput,
  type EnvironmentCuePatch,
  type EnvironmentSpace,
  type EnvironmentSpaceInput,
  type EnvironmentSpacePatch,
  reorderSortOrders,
  utcMidnightToLocalDate,
  withCueChanges,
} from '@habit/shared';
import { assertNotInFuture, recordNotFound, ruleViolation } from '../../common/records/errors.js';
import { isUniqueViolation } from '../../common/records/prisma-errors.js';
import type { CreateResult } from '../identities/identities.service.js';
import { toCueResponse, toSpaceResponse } from './environment.mapper.js';
import { EnvironmentRepository } from './environment.repository.js';

/** The user's Environment audit: spaces (places, screens, people) and the cues in each. */
@Injectable()
export class EnvironmentService {
  constructor(private readonly environment: EnvironmentRepository) {}

  async list(userId: string): Promise<EnvironmentSpace[]> {
    return (await this.environment.listSpaces(userId)).map(toSpaceResponse);
  }

  /** Idempotent create (client-generated id): a repeated id returns the existing space. */
  async createSpace(
    userId: string,
    id: string,
    input: EnvironmentSpaceInput,
  ): Promise<CreateResult<EnvironmentSpace>> {
    const existing = await this.environment.findSpace(userId, id);
    if (existing) return { record: toSpaceResponse(existing), created: false };

    if ((await this.environment.countSpaces(userId)) >= ENVIRONMENT_MAX_SPACES) {
      throw ruleViolation([
        { path: ['name'], message: `An audit holds up to ${ENVIRONMENT_MAX_SPACES} spaces` },
      ]);
    }

    try {
      const sortOrder = await this.environment.nextSortOrder(userId);
      const row = await this.environment.createSpace(userId, id, input, sortOrder);
      return { record: toSpaceResponse(row), created: true };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // A racing retry, or an id that belongs to another user (never revealed: 404).
      const row = await this.environment.findSpace(userId, id);
      if (!row) throw recordNotFound('Space');
      return { record: toSpaceResponse(row), created: false };
    }
  }

  async updateSpace(
    userId: string,
    id: string,
    patch: EnvironmentSpacePatch,
  ): Promise<EnvironmentSpace> {
    const row = await this.environment.updateSpace(userId, id, {
      ...(patch.name !== undefined && { name: patch.name }),
      ...(patch.kind !== undefined && { kind: patch.kind }),
    });
    if (!row) throw recordNotFound('Space');
    return toSpaceResponse(row);
  }

  /** Deleting is final (the cues go too), and repeating it is a 404 like any missing record. */
  async removeSpace(userId: string, id: string): Promise<void> {
    if (!(await this.environment.deleteSpace(userId, id))) throw recordNotFound('Space');
  }

  /** `PUT /environment/spaces/order`. Every id must be one of the user's spaces. */
  async reorderSpaces(userId: string, ids: readonly string[]): Promise<EnvironmentSpace[]> {
    const unique = [...new Set(ids)];
    const spaces = await this.environment.findSpaces(userId, unique);
    if (spaces.length !== unique.length) throw recordNotFound('Space');
    await this.environment.setSortOrders(userId, reorderSortOrders(spaces, unique));
    return this.list(userId);
  }

  /** Idempotent create. The space must be the caller's (else 404) and not full. */
  async createCue(
    userId: string,
    id: string,
    input: EnvironmentCueInput,
  ): Promise<CreateResult<EnvironmentCue>> {
    const existing = await this.environment.findCue(userId, id);
    if (existing) return { record: toCueResponse(existing), created: false };

    if (!(await this.environment.findSpace(userId, input.spaceId))) throw recordNotFound('Space');
    if (
      (await this.environment.countCues(userId, input.spaceId)) >= ENVIRONMENT_MAX_CUES_PER_SPACE
    ) {
      throw ruleViolation([
        {
          path: ['text'],
          message: `A space holds up to ${ENVIRONMENT_MAX_CUES_PER_SPACE} cues`,
        },
      ]);
    }

    try {
      const row = await this.environment.createCue(userId, id, input.spaceId, {
        text: input.text,
        effect: input.effect,
        change: input.change,
      });
      return { record: toCueResponse(row), created: true };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const row = await this.environment.findCue(userId, id);
      if (!row) throw recordNotFound('Cue');
      return { record: toCueResponse(row), created: false };
    }
  }

  async updateCue(userId: string, id: string, patch: EnvironmentCuePatch): Promise<EnvironmentCue> {
    if (patch.changeDoneOn) {
      assertNotInFuture(patch.changeDoneOn, {
        path: ['changeDoneOn'],
        message: 'The change can’t be done in the future',
      });
    }
    const current = await this.environment.findCue(userId, id);
    if (!current) throw recordNotFound('Cue');

    const next = withCueChanges(
      {
        text: current.text,
        effect: toCueResponse(current).effect,
        change: current.change,
        changeDoneOn: current.changeDoneOn ? utcMidnightToLocalDate(current.changeDoneOn) : null,
      },
      patch,
    );
    const row = await this.environment.updateCue(userId, id, next);
    if (!row) throw recordNotFound('Cue');
    return toCueResponse(row);
  }

  async removeCue(userId: string, id: string): Promise<void> {
    if (!(await this.environment.deleteCue(userId, id))) throw recordNotFound('Cue');
  }
}
