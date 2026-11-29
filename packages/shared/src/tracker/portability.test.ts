import { describe, expect, it } from 'vitest';
import { plan, PLAN_ID, slip } from '../slip-ups/fixtures.test-utils.js';
import { entry, trackedHabit } from './fixtures.test-utils.js';
import {
  type ExportFile,
  type ExportFileInput,
  ExportFileSchema,
  exportFileIssues,
} from './portability.js';

const identity = {
  id: '3c0f1e7a-8b2d-4c5e-9f6a-1b2c3d4e5f60',
  statement: 'I am a runner',
  why: null,
  goal: null,
  status: 'active',
  version: 1,
  createdAt: '2026-11-01T08:00:00.000Z',
  updatedAt: '2026-11-01T08:00:00.000Z',
} as const;

function exportFile(overrides: Partial<ExportFileInput> = {}): ExportFile {
  const habit = trackedHabit({ identityId: identity.id });
  return ExportFileSchema.parse({
    format: 'habit-tracker-export',
    version: 1,
    exportedAt: '2026-11-29T08:00:00.000Z',
    account: { email: 'karan@example.com', name: null },
    settings: {
      weekStartsOn: 1,
      reviewDay: 0,
      timezone: 'Asia/Kolkata',
      theme: 'dark',
      onboardingDone: true,
    },
    identities: [identity],
    habits: [habit],
    entries: [entry('2026-11-02', 'done'), entry('2026-11-03', 'minimum')],
    ...overrides,
  });
}

const issuePaths = (file: ExportFile) => exportFileIssues(file).map((i) => i.path.join('.'));

describe('ExportFileSchema', () => {
  it('reads a file this app exported', () => {
    expect(exportFileIssues(exportFile())).toEqual([]);
  });

  it('refuses another format or a newer version', () => {
    const file = { ...exportFile(), format: 'something-else' };
    expect(ExportFileSchema.safeParse(file).error?.issues[0]?.message).toBe(
      'This isn’t a Habit Tracker export file',
    );
    expect(ExportFileSchema.safeParse({ ...exportFile(), version: 2 }).success).toBe(false);
  });

  it('a file exported before Phase 4 has no plans or slip-ups, and still reads', () => {
    const { obstaclePlans: _plans, slipUps: _slips, ...older } = exportFile();
    const parsed = ExportFileSchema.parse(older);
    expect(parsed.obstaclePlans).toEqual([]);
    expect(parsed.slipUps).toEqual([]);
  });

  it('keeps deleted plans (slip-ups still point at them)', () => {
    const file = exportFile({
      obstaclePlans: [{ ...plan(), deletedAt: '2026-11-20T08:00:00.000Z' }],
      slipUps: [slip('2026-11-05', { obstaclePlanId: PLAN_ID, planOutcome: 'used-worked' })],
    });
    expect(exportFileIssues(file)).toEqual([]);
    expect(ExportFileSchema.parse({ ...file, obstaclePlans: [plan()] }).obstaclePlans[0]).toEqual({
      ...plan(),
      deletedAt: null,
    });
  });
});

describe('exportFileIssues', () => {
  it('every reference must point inside the file', () => {
    const file = exportFile({ identities: [] });
    file.entries.push(entry('2026-11-04', 'done', { habitId: identity.id }));
    expect(issuePaths(file)).toEqual(['habits.0.identityId', 'entries.2.habitId']);
  });

  it('ids are unique, and there is one check-in per habit and day', () => {
    const file = exportFile();
    file.habits.push(file.habits[0]!);
    file.entries.push({ ...file.entries[0]!, id: '00000000-0000-4000-8000-0000000000ff' });
    expect(issuePaths(file)).toEqual([
      'habits.0.id',
      'habits.1.id',
      'entries.0.date',
      'entries.2.date',
    ]);
  });

  it('check-ins can’t be before their habit started', () => {
    const file = exportFile({ entries: [entry('2026-11-01', 'done')] });
    expect(exportFileIssues(file)).toEqual([
      { path: ['entries', 0, 'date'], message: 'This check-in is before its habit started' },
    ]);
  });

  it('each habit passes the Designer’s rules (a build habit needs its 2-minute version)', () => {
    const file = exportFile();
    const habit = file.habits[0]!;
    file.habits[0] = {
      ...habit,
      design: { ...habit.design, easy: { ...habit.design.easy, twoMinuteVersion: undefined } },
    };
    expect(issuePaths(file)).toEqual(['habits.0.design.easy.twoMinuteVersion']);
  });

  it('plans and slip-ups point at the file’s habits and plans, and slips aren’t before the start', () => {
    const elsewhere = '8f4b5c6d-7e8f-4091-8b2c-c3d4e5f60718';
    const file = exportFile({
      obstaclePlans: [plan(), plan(), plan({ id: elsewhere, habitId: elsewhere })],
      slipUps: [
        slip('2026-11-01'),
        slip('2026-11-05', { habitId: elsewhere }),
        slip('2026-11-05', { obstaclePlanId: elsewhere, planOutcome: 'not-used' }),
        slip('2026-11-05', { newPlanCreated: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' }),
      ],
    });
    expect(issuePaths(file)).toEqual([
      'obstaclePlans.0.id',
      'obstaclePlans.1.id',
      'obstaclePlans.2.habitId',
      'slipUps.0.date',
      'slipUps.1.habitId',
      'slipUps.2.obstaclePlanId',
      'slipUps.3.newPlanCreated',
    ]);
  });
});
