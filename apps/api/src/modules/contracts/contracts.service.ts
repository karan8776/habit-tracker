import { Injectable } from '@nestjs/common';
import { type ContractData, type HabitContract, nextSignedAt } from '@habit/shared';
import { recordNotFound } from '../../common/records/errors.js';
import { isUniqueViolation } from '../../common/records/prisma-errors.js';
import type { CreateResult } from '../identities/identities.service.js';
import { toContractResponse } from './contracts.mapper.js';
import { ContractsRepository } from './contracts.repository.js';

/** A habit's contract: a commitment, a consequence and an optional partner (Atomic Habits ch. 17). */
@Injectable()
export class ContractsService {
  constructor(private readonly contracts: ContractsRepository) {}

  async list(userId: string): Promise<HabitContract[]> {
    return (await this.contracts.list(userId)).map(toContractResponse);
  }

  async get(userId: string, habitId: string): Promise<HabitContract> {
    const row = await this.contracts.find(userId, habitId);
    if (!row) throw recordNotFound('Contract');
    return toContractResponse(row);
  }

  /** Create or replace the habit's contract: repeating the same request changes nothing. */
  async save(
    userId: string,
    habitId: string,
    input: ContractData,
  ): Promise<CreateResult<HabitContract>> {
    // Another user's habit is a 404, like a missing one.
    if (!(await this.contracts.habitExists(userId, habitId))) throw recordNotFound('Habit');

    const fieldsFor = (previous: Date | null) => ({
      commitment: input.commitment,
      consequence: input.consequence,
      partnerName: input.partnerName,
      signedAt: nextSignedAt(previous?.toISOString(), input.signed, new Date()),
    });
    const withDate = (fields: ReturnType<typeof fieldsFor>) => ({
      ...fields,
      signedAt: fields.signedAt ? new Date(fields.signedAt) : null,
    });

    const existing = await this.contracts.find(userId, habitId);
    if (existing) {
      const row = await this.contracts.update(
        userId,
        habitId,
        withDate(fieldsFor(existing.signedAt)),
      );
      if (!row) throw recordNotFound('Contract');
      return { record: toContractResponse(row), created: false };
    }
    try {
      const row = await this.contracts.create(userId, habitId, withDate(fieldsFor(null)));
      return { record: toContractResponse(row), created: true };
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      // A racing request created it first: replace that one.
      const row = await this.contracts.update(userId, habitId, withDate(fieldsFor(null)));
      if (!row) throw recordNotFound('Contract');
      return { record: toContractResponse(row), created: false };
    }
  }

  /** Tearing a contract up is final; repeating it is a 404 like any missing record. */
  async remove(userId: string, habitId: string): Promise<void> {
    if (!(await this.contracts.delete(userId, habitId))) throw recordNotFound('Contract');
  }
}
