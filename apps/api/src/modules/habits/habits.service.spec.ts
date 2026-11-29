import { ConflictException } from '@nestjs/common';
import { type HabitInput, HabitInputSchema, toLocalDate } from '@habit/shared';
import { describe, expect, it, vi } from 'vitest';
import type { Habit as HabitRow } from '../../generated/prisma/client.js';
import type { IdentitiesRepository } from '../identities/identities.repository.js';
import type { HabitsRepository } from './habits.repository.js';
import { HabitsService } from './habits.service.js';

const USER = '01a222d2-ac0b-7206-8e57-e75ae721b9ab';
const ID = '0f5c6f5e-2b1c-4c1d-9a5e-6f7a8b9c0d1e';
const TODAY = toLocalDate(new Date(), 'UTC');

const input: HabitInput = HabitInputSchema.parse({
  kind: 'break',
  name: 'No phone in bed',
  design: { obvious: { environmentCue: 'Charge it in the kitchen' } },
  schedule: { type: 'daily' },
  measure: { type: 'check' },
  startDate: '2026-11-01',
});

function row(overrides: Partial<HabitRow> = {}): HabitRow {
  return {
    id: ID,
    userId: USER,
    identityId: null,
    kind: 'break',
    name: input.name,
    icon: null,
    color: 'teal',
    fullVersion: null,
    design: input.design,
    schedule: input.schedule,
    scheduleHistory: [{ from: '2026-11-01', schedule: input.schedule }],
    measure: input.measure,
    level: 1,
    levelHistory: [{ date: '2026-11-01', level: 1, measure: input.measure }],
    startDate: new Date(Date.UTC(2026, 10, 1)),
    status: 'active',
    pausePeriods: [],
    sortOrder: 0,
    version: 1,
    createdAt: new Date('2026-11-01T08:00:00.000Z'),
    updatedAt: new Date('2026-11-01T08:00:00.000Z'),
    ...overrides,
  };
}

function setup() {
  const habits = {
    find: vi.fn().mockResolvedValue(row()),
    updateIfVersion: vi.fn(),
    exists: vi.fn().mockResolvedValue(true),
  };
  const identities = { exists: vi.fn().mockResolvedValue(true) };
  const service = new HabitsService(
    habits as unknown as HabitsRepository,
    identities as unknown as IdentitiesRepository,
  );
  return { service, habits, identities };
}

describe('HabitsService', () => {
  it('an edit that loses the race to another device (compare-and-swap) is a 409', async () => {
    const { service, habits } = setup();
    habits.updateIfVersion.mockResolvedValue(null);
    habits.find
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(row({ name: 'Saved elsewhere', version: 2 }));

    const error: unknown = await service
      .update(USER, ID, 1, { today: TODAY, name: 'Mine' })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({
      code: 'VERSION_CONFLICT',
      current: { name: 'Saved elsewhere', version: 2 },
    });
    expect(habits.updateIfVersion).toHaveBeenCalledWith(
      USER,
      1,
      expect.objectContaining({ name: 'Mine' }),
    );
  });

  it('a status change retries on top of a concurrent edit', async () => {
    const { service, habits } = setup();
    habits.find
      .mockResolvedValueOnce(row())
      .mockResolvedValueOnce(row({ name: 'Renamed elsewhere', version: 2 }));
    habits.updateIfVersion
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(row({ status: 'paused', version: 3 }));

    const habit = await service.act(USER, ID, 'pause', TODAY);
    expect(habit.status).toBe('paused');
    expect(habits.updateIfVersion).toHaveBeenLastCalledWith(
      USER,
      2,
      expect.objectContaining({ name: 'Renamed elsewhere', status: 'paused' }),
    );
  });

  it('gives up after a few lost races', async () => {
    const { service, habits } = setup();
    habits.updateIfVersion.mockResolvedValue(null);
    await expect(service.act(USER, ID, 'archive', TODAY)).rejects.toBeInstanceOf(ConflictException);
    expect(habits.updateIfVersion).toHaveBeenCalledTimes(3);
  });

  it('doesn’t write a status change that changes nothing', async () => {
    const { service, habits } = setup();
    await service.act(USER, ID, 'resume', TODAY);
    expect(habits.updateIfVersion).not.toHaveBeenCalled();
  });

  it('checks references only when they change', async () => {
    const { service, habits, identities } = setup();
    habits.updateIfVersion.mockResolvedValue(row({ name: 'x', version: 2 }));
    await service.update(USER, ID, 1, { today: TODAY, name: 'x' });
    expect(identities.exists).not.toHaveBeenCalled();
    expect(habits.exists).not.toHaveBeenCalled();
  });
});
