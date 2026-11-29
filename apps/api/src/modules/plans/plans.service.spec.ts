import { ConflictException, NotFoundException } from '@nestjs/common';
import { ObstaclePlanInputSchema } from '@habit/shared';
import { describe, expect, it, vi } from 'vitest';
import type { Habit as HabitRow, ObstaclePlan as PlanRow } from '../../generated/prisma/client.js';
import type { HabitsRepository } from '../habits/habits.repository.js';
import type { PlansRepository } from './plans.repository.js';
import { PlansService } from './plans.service.js';

const USER = '01a222d2-ac0b-7206-8e57-e75ae721b9ab';
const HABIT = '0f5c6f5e-2b1c-4c1d-9a5e-6f7a8b9c0d1e';
const PLAN = '5d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6';

const habitRow = (status = 'active') =>
  ({
    id: HABIT,
    userId: USER,
    identityId: null,
    kind: 'break',
    name: 'No phone in bed',
    icon: null,
    color: 'teal',
    fullVersion: null,
    design: { obvious: { environmentCue: 'Charge it in the kitchen' } },
    schedule: { type: 'daily' },
    scheduleHistory: [{ from: '2026-11-01', schedule: { type: 'daily' } }],
    measure: { type: 'check' },
    level: 1,
    levelHistory: [{ date: '2026-11-01', level: 1, measure: { type: 'check' } }],
    startDate: new Date(Date.UTC(2026, 10, 1)),
    status,
    pausePeriods: [],
    sortOrder: 0,
    version: 1,
    createdAt: new Date('2026-11-01T08:00:00.000Z'),
    updatedAt: new Date('2026-11-01T08:00:00.000Z'),
  }) satisfies HabitRow;

function planRow(overrides: Partial<PlanRow> = {}): PlanRow {
  return {
    id: PLAN,
    userId: USER,
    habitId: HABIT,
    category: 'emotional',
    ifTrigger: 'I feel the urge to scroll in bed',
    thenResponse: 'put the phone in the other room',
    timesUsed: 0,
    active: true,
    version: 1,
    createdAt: new Date('2026-11-02T08:00:00.000Z'),
    updatedAt: new Date('2026-11-02T08:00:00.000Z'),
    deletedAt: null,
    ...overrides,
  };
}

interface SetupOptions {
  plan?: PlanRow | null;
  habit?: HabitRow | null;
}

function setup({ plan = null, habit = habitRow() }: SetupOptions = {}) {
  const plans = {
    list: vi.fn().mockResolvedValue([]),
    find: vi.fn().mockResolvedValue(plan),
    create: vi.fn((_user: string, created: { id: string }) =>
      Promise.resolve(planRow({ id: created.id })),
    ),
    updateIfVersion: vi.fn((_u: string, _id: string, version: number, changes: object) =>
      Promise.resolve(planRow({ ...changes, version: version + 1 })),
    ),
    softDelete: vi.fn(),
  };
  const habits = {
    find: vi.fn().mockResolvedValue(habit),
    exists: vi.fn().mockResolvedValue(habit !== null),
  };
  const service = new PlansService(
    plans as unknown as PlansRepository,
    habits as unknown as HabitsRepository,
  );
  return { service, plans, habits };
}

const input = ObstaclePlanInputSchema.parse({
  habitId: HABIT,
  category: 'emotional',
  ifTrigger: 'I feel the urge to scroll in bed',
  thenResponse: 'put the phone in the other room',
});

describe('PlansService', () => {
  it('creates a plan; repeating the create returns it unchanged', async () => {
    const { service, plans } = setup();
    expect(await service.create(USER, PLAN, input)).toMatchObject({ created: true });
    plans.find.mockResolvedValue(planRow());
    expect(await service.create(USER, PLAN, input)).toMatchObject({
      created: false,
      record: { id: PLAN, timesUsed: 0 },
    });
    expect(plans.create).toHaveBeenCalledTimes(1);
  });

  it('a plan for an archived habit is 409 ARCHIVED; another user’s habit is 404', async () => {
    await expect(
      setup({ habit: habitRow('archived') }).service.create(USER, PLAN, input),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(setup({ habit: null }).service.create(USER, PLAN, input)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('an edit needs the current version (409 with `current` otherwise)', async () => {
    const { service, plans } = setup({ plan: planRow({ version: 3 }) });
    await expect(service.update(USER, PLAN, 2, { active: false })).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(await service.update(USER, PLAN, 3, { active: false })).toMatchObject({
      active: false,
      version: 4,
    });
    expect(plans.updateIfVersion).toHaveBeenCalledTimes(1);
  });

  it('an edit that changes nothing writes nothing', async () => {
    const { service, plans } = setup({ plan: planRow() });
    await service.update(USER, PLAN, 1, { active: true });
    expect(plans.updateIfVersion).not.toHaveBeenCalled();
  });

  it('a deleted plan can’t be edited (404), and deleting it again is fine', async () => {
    const deleted = planRow({ deletedAt: new Date('2026-11-20T08:00:00.000Z') });
    const { service, plans } = setup({ plan: deleted });
    await expect(service.update(USER, PLAN, 1, { active: false })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.create(USER, PLAN, input)).rejects.toBeInstanceOf(NotFoundException);
    await service.remove(USER, PLAN);
    expect(plans.softDelete).not.toHaveBeenCalled();
  });

  it('deleting is a soft delete', async () => {
    const { service, plans } = setup({ plan: planRow() });
    await service.remove(USER, PLAN);
    expect(plans.softDelete).toHaveBeenCalledWith(USER, PLAN);
  });

  it('listing one habit’s plans needs the habit to be the user’s', async () => {
    await expect(setup({ habit: null }).service.list(USER, HABIT)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
