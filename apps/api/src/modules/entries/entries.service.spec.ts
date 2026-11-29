import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { EntryInputSchema, HabitInputSchema } from '@habit/shared';
import { describe, expect, it, vi } from 'vitest';
import type {
  HabitEntry as HabitEntryRow,
  Habit as HabitRow,
} from '../../generated/prisma/client.js';
import type { HabitsRepository } from '../habits/habits.repository.js';
import type { EntriesRepository } from './entries.repository.js';
import { EntriesService } from './entries.service.js';

const USER = '01a222d2-ac0b-7206-8e57-e75ae721b9ab';
const HABIT = '0f5c6f5e-2b1c-4c1d-9a5e-6f7a8b9c0d1e';

const pushUps = HabitInputSchema.parse({
  kind: 'build',
  name: 'Push-ups',
  design: {
    obvious: {
      implementationIntention: { behavior: 'do push-ups', time: '07:00', location: 'home' },
    },
    easy: { twoMinuteVersion: 'One push-up' },
  },
  schedule: { type: 'daily' },
  measure: { type: 'count', target: 20, unit: 'push-ups' },
  startDate: '2026-11-01',
});

function habitRow(overrides: Partial<HabitRow> = {}): HabitRow {
  return {
    id: HABIT,
    userId: USER,
    identityId: null,
    kind: 'build',
    name: pushUps.name,
    icon: null,
    color: 'teal',
    fullVersion: null,
    design: pushUps.design,
    schedule: pushUps.schedule,
    scheduleHistory: [{ from: '2026-11-01', schedule: pushUps.schedule }],
    measure: pushUps.measure,
    level: 1,
    levelHistory: [{ date: '2026-11-01', level: 1, measure: pushUps.measure }],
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

function entryRow(overrides: Partial<HabitEntryRow> = {}): HabitEntryRow {
  return {
    id: '0193f0c4-0000-7000-8000-000000000001',
    userId: USER,
    habitId: HABIT,
    date: new Date(Date.UTC(2026, 10, 10)),
    status: 'done',
    value: 20,
    note: null,
    skipReason: null,
    version: 1,
    createdAt: new Date('2026-11-10T08:00:00.000Z'),
    updatedAt: new Date('2026-11-10T08:00:00.000Z'),
    ...overrides,
  };
}

function setup(habit: HabitRow | null = habitRow()) {
  const entries = {
    list: vi.fn().mockResolvedValue([]),
    find: vi.fn().mockResolvedValue(null),
    upsert: vi.fn(
      (_user: string, _habit: string, _date: string, input: { status: string; value: number }) =>
        Promise.resolve(entryRow({ status: input.status, value: input.value })),
    ),
    delete: vi.fn(),
  };
  const habits = {
    find: vi.fn().mockResolvedValue(habit),
    exists: vi.fn().mockResolvedValue(habit !== null),
  };
  const service = new EntriesService(
    entries as unknown as EntriesRepository,
    habits as unknown as HabitsRepository,
  );
  return { service, entries, habits };
}

const checkIn = (body: unknown) => EntryInputSchema.parse(body);

describe('EntriesService', () => {
  it('a value at or above the target is done, below it is minimum (server-normalised)', async () => {
    const { service, entries } = setup();
    await service.put(USER, HABIT, '2026-11-10', checkIn({ status: 'minimum', value: 25 }));
    await service.put(USER, HABIT, '2026-11-10', checkIn({ status: 'done', value: 5 }));
    expect(entries.upsert.mock.calls.map((call) => call[3].status)).toEqual(['done', 'minimum']);
  });

  it('repeating the same check-in writes nothing (an offline retry)', async () => {
    const { service, entries } = setup();
    entries.find.mockResolvedValue(entryRow());
    const result = await service.put(
      USER,
      HABIT,
      '2026-11-10',
      checkIn({ status: 'done', value: 20 }),
    );
    expect(entries.upsert).not.toHaveBeenCalled();
    expect(result).toMatchObject({ date: '2026-11-10', status: 'done', value: 20 });
  });

  it('refuses days before the start and days that haven’t started anywhere yet', async () => {
    const { service } = setup();
    await expect(
      service.put(USER, HABIT, '2026-10-31', checkIn({ status: 'done' })),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.put(USER, HABIT, '2099-01-01', checkIn({ status: 'done' })),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('an archived habit can’t be checked in or undone (archive wins)', async () => {
    const { service, entries } = setup(habitRow({ status: 'archived' }));
    await expect(
      service.put(USER, HABIT, '2026-11-10', checkIn({ status: 'done' })),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(service.remove(USER, HABIT, '2026-11-10')).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(entries.delete).not.toHaveBeenCalled();
  });

  it('another user’s (or an unknown) habit is a 404', async () => {
    const { service } = setup(null);
    await expect(
      service.put(USER, HABIT, '2026-11-10', checkIn({ status: 'done' })),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.list(USER, { habitId: HABIT })).rejects.toBeInstanceOf(NotFoundException);
  });

  it('lists the last 90 days by default', async () => {
    const { service, entries } = setup();
    await service.list(USER, {}, new Date('2026-11-29T12:00:00.000Z'));
    expect(entries.list).toHaveBeenCalledWith(USER, {
      from: '2026-08-31',
      to: undefined,
      habitId: undefined,
    });
  });
});
