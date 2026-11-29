import { describe, expect, it } from 'vitest';
import { entry, trackedHabit } from './fixtures.test-utils.js';
import { type ExportFile, ExportFileSchema, exportFileIssues } from './portability.js';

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

function exportFile(overrides: Partial<ExportFile> = {}): ExportFile {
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
});
