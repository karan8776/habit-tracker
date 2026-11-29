import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { SlipUpInputSchema } from '@habit/shared';
import { describe, expect, it, vi } from 'vitest';
import { Prisma } from '../../generated/prisma/client.js';
import type {
  Habit as HabitRow,
  ObstaclePlan as PlanRow,
  SlipUp as SlipUpRow,
} from '../../generated/prisma/client.js';
import type { HabitsRepository } from '../habits/habits.repository.js';
import type { PlansRepository } from '../plans/plans.repository.js';
import type { LogSlipUp, SlipUpsRepository } from './slip-ups.repository.js';
import { SlipUpsService } from './slip-ups.service.js';

const USER = '01a222d2-ac0b-7206-8e57-e75ae721b9ab';
const HABIT = '0f5c6f5e-2b1c-4c1d-9a5e-6f7a8b9c0d1e';
const PLAN = '5d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6';
const NEW_PLAN = '6e2f3a4b-5c6d-4e7f-8a90-a1b2c3d4e5f6';
const SLIP = '7f3a4b5c-6d7e-4f80-9a1b-b2c3d4e5f607';
const NOW = new Date('2026-11-10T21:00:00.000Z');

const habitRow = (status = 'active'): HabitRow => ({
  id: HABIT,
  userId: USER,
  identityId: null,
  kind: 'build',
  name: 'Read',
  icon: null,
  color: 'teal',
  fullVersion: null,
  design: {
    obvious: { implementationIntention: { behavior: 'read', time: '21:30', location: 'bed' } },
    easy: { twoMinuteVersion: 'Read one page' },
  },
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
});

const planRow = (overrides: Partial<PlanRow> = {}): PlanRow => ({
  id: PLAN,
  userId: USER,
  habitId: HABIT,
  category: 'energy',
  ifTrigger: 'I’m exhausted',
  thenResponse: 'read one page',
  timesUsed: 0,
  active: true,
  version: 1,
  createdAt: NOW,
  updatedAt: NOW,
  deletedAt: null,
  ...overrides,
});

const slipRow = (): SlipUpRow => ({
  id: SLIP,
  userId: USER,
  habitId: HABIT,
  date: new Date(Date.UTC(2026, 10, 10)),
  category: 'energy',
  whatHappened: 'Fell asleep',
  obstaclePlanId: null,
  planOutcome: 'no-plan',
  lawToStrengthen: null,
  recoveryAction: 'Tomorrow: read one page at 21:30',
  newPlanCreated: null,
  version: 1,
  createdAt: NOW,
  updatedAt: NOW,
});

const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: 'test',
  });

interface SetupOptions {
  habit?: HabitRow | null;
  plans?: Record<string, PlanRow>;
}

function setup({ habit = habitRow(), plans = {} }: SetupOptions = {}) {
  const slipUps = {
    list: vi.fn().mockResolvedValue([]),
    find: vi.fn().mockResolvedValue(null),
    log: vi.fn((_user: string, _log: LogSlipUp) => Promise.resolve(slipRow())),
  };
  const habits = {
    find: vi.fn().mockResolvedValue(habit),
    exists: vi.fn().mockResolvedValue(habit !== null),
  };
  const planRepo = {
    find: vi.fn((_user: string, id: string) => Promise.resolve(plans[id] ?? null)),
  };
  const service = new SlipUpsService(
    slipUps as unknown as SlipUpsRepository,
    habits as unknown as HabitsRepository,
    planRepo as unknown as PlansRepository,
  );
  return { service, slipUps };
}

const slip = (overrides: Record<string, unknown> = {}) =>
  SlipUpInputSchema.parse({
    habitId: HABIT,
    date: '2026-11-10',
    category: 'energy',
    whatHappened: 'Fell asleep',
    recoveryAction: 'Tomorrow: read one page at 21:30',
    ...overrides,
  });

describe('SlipUpsService.log', () => {
  it('logs a slip once; a retry returns it and does nothing again', async () => {
    const { service, slipUps } = setup();
    expect(await service.log(USER, SLIP, slip(), NOW)).toMatchObject({ created: true });
    slipUps.find.mockResolvedValue(slipRow());
    expect(await service.log(USER, SLIP, slip(), NOW)).toMatchObject({
      created: false,
      record: { id: SLIP, date: '2026-11-10' },
    });
    expect(slipUps.log).toHaveBeenCalledTimes(1);
  });

  it('counts the plan only when it was used', async () => {
    const { service, slipUps } = setup({ plans: { [PLAN]: planRow() } });
    await service.log(USER, SLIP, slip({ planOutcome: 'used-failed', obstaclePlanId: PLAN }), NOW);
    await service.log(USER, SLIP, slip({ planOutcome: 'not-used', obstaclePlanId: PLAN }), NOW);
    expect(slipUps.log.mock.calls.map(([, log]) => log.countPlanUse)).toEqual([true, false]);
  });

  it('a plan deleted meanwhile is still the one the user picked', async () => {
    const deleted = planRow({ deletedAt: NOW });
    const { service } = setup({ plans: { [PLAN]: deleted } });
    await expect(
      service.log(USER, SLIP, slip({ planOutcome: 'used-worked', obstaclePlanId: PLAN }), NOW),
    ).resolves.toMatchObject({ created: true });
  });

  it('refuses a plan of another habit (or user), a future day and an archived habit', async () => {
    const { service } = setup({ plans: { [PLAN]: planRow({ habitId: NEW_PLAN }) } });
    await expect(
      service.log(USER, SLIP, slip({ planOutcome: 'used-worked', obstaclePlanId: PLAN }), NOW),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.log(USER, SLIP, slip({ date: '2026-11-13' }), NOW)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      setup({ habit: habitRow('archived') }).service.log(USER, SLIP, slip(), NOW),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      setup({ habit: null }).service.log(USER, SLIP, slip(), NOW),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('creates the new plan with the slip, unless an earlier attempt already did', async () => {
    const newPlan = {
      id: NEW_PLAN,
      category: 'energy',
      ifTrigger: 'I’m tired',
      thenResponse: 'one page',
    };
    const first = setup();
    await first.service.log(USER, SLIP, slip({ newPlan }), NOW);
    expect(first.slipUps.log.mock.calls[0]![1].newPlan).toMatchObject({
      id: NEW_PLAN,
      habitId: HABIT,
    });
    expect(first.slipUps.log.mock.calls[0]![1].slipUp.newPlanCreated).toBe(NEW_PLAN);

    const again = setup({ plans: { [NEW_PLAN]: planRow({ id: NEW_PLAN }) } });
    await again.service.log(USER, SLIP, slip({ newPlan }), NOW);
    expect(again.slipUps.log.mock.calls[0]![1].newPlan).toBeUndefined();
  });

  it('a racing request: tries again, and returns the slip it finds', async () => {
    const { service, slipUps } = setup();
    slipUps.log.mockRejectedValueOnce(uniqueViolation());
    slipUps.find.mockResolvedValueOnce(null).mockResolvedValueOnce(slipRow());
    expect(await service.log(USER, SLIP, slip(), NOW)).toMatchObject({ created: false });
  });

  it('an id that keeps colliding (another account’s) is a 404, never revealed', async () => {
    const { service, slipUps } = setup();
    slipUps.log.mockRejectedValue(uniqueViolation());
    await expect(service.log(USER, SLIP, slip(), NOW)).rejects.toBeInstanceOf(NotFoundException);
    expect(slipUps.log).toHaveBeenCalledTimes(3);
  });
});

describe('SlipUpsService.patterns', () => {
  it('counts the listed slips with the shared rules', async () => {
    const { service, slipUps } = setup();
    slipUps.list.mockResolvedValue([slipRow(), slipRow()]);
    const patterns = await service.patterns(USER, {}, NOW);
    expect(patterns.total).toBe(2);
    expect(patterns.byCategory.energy).toBe(2);
    expect(slipUps.list).toHaveBeenCalledWith(USER, {
      from: '2026-08-12',
      to: undefined,
      habitId: undefined,
    });
  });
});
