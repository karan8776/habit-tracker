import { describe, expect, it } from 'vitest';
import {
  BREAK_HAS_NO_MINIMUM,
  CHECK_HAS_NO_VALUE,
  CHECK_IN_BEFORE_START,
  CHECK_IN_IN_FUTURE,
  checkInIssues,
  normalizedCheckIn,
  statusForValue,
  VALUE_MUST_BE_POSITIVE,
} from './check-in.js';
import { trackedHabit } from './fixtures.test-utils.js';

const pushUps = { type: 'count', target: 20, unit: 'push-ups' } as const;
const reading = { type: 'duration', targetMinutes: 30 } as const;

describe('statusForValue (§3.2)', () => {
  it.each([
    [pushUps, 20, 'done'],
    [pushUps, 25, 'done'],
    [pushUps, 5, 'minimum'],
    [pushUps, 0.5, 'minimum'],
    [pushUps, 0, undefined],
    [reading, 30, 'done'],
    [reading, 10, 'minimum'],
    [{ type: 'check' } as const, 1, undefined],
  ])('%o with %d → %s', (measure, value, expected) => {
    expect(statusForValue(measure, value)).toBe(expected);
  });
});

describe('checkInIssues', () => {
  const habit = trackedHabit({ measure: pushUps, startDate: '2026-11-02' });
  const done = { status: 'done', value: null } as const;

  it('accepts a normal check-in', () => {
    expect(checkInIssues(habit, '2026-11-05', { status: 'done', value: 20 }, '2026-11-05')).toEqual(
      [],
    );
    expect(checkInIssues(habit, '2026-11-05', done)).toEqual([]);
  });

  it('refuses days before the start, and future days when given today', () => {
    expect(checkInIssues(habit, '2026-11-01', done)).toEqual([
      { path: ['date'], message: CHECK_IN_BEFORE_START },
    ]);
    expect(checkInIssues(habit, '2026-11-06', done, '2026-11-05')).toEqual([
      { path: ['date'], message: CHECK_IN_IN_FUTURE },
    ]);
  });

  it('a break habit has no 2-minute version', () => {
    const breakHabit = trackedHabit({ kind: 'break' });
    expect(checkInIssues(breakHabit, '2026-11-05', { status: 'minimum', value: null })).toEqual([
      { path: ['status'], message: BREAK_HAS_NO_MINIMUM },
    ]);
  });

  it('values: none for a check habit, and more than 0 for a count', () => {
    expect(checkInIssues(trackedHabit(), '2026-11-05', { status: 'done', value: 3 })).toEqual([
      { path: ['value'], message: CHECK_HAS_NO_VALUE },
    ]);
    expect(checkInIssues(habit, '2026-11-05', { status: 'done', value: 0 })).toEqual([
      { path: ['value'], message: VALUE_MUST_BE_POSITIVE },
    ]);
  });
});

describe('normalizedCheckIn', () => {
  const habit = trackedHabit({
    measure: { type: 'count', target: 30, unit: 'push-ups' },
    levelHistory: [
      { date: '2026-11-02', level: 1, measure: pushUps },
      { date: '2026-11-16', level: 2, measure: { type: 'count', target: 30, unit: 'push-ups' } },
    ],
  });

  it('the value decides between done and minimum', () => {
    expect(normalizedCheckIn(habit, '2026-11-10', { status: 'minimum', value: 25 })).toEqual({
      status: 'done',
      value: 25,
    });
    expect(normalizedCheckIn(habit, '2026-11-10', { status: 'done', value: 5 })).toEqual({
      status: 'minimum',
      value: 5,
    });
  });

  it('against the target of that day, so a later level-up never rewrites the past', () => {
    expect(normalizedCheckIn(habit, '2026-11-15', { status: 'done', value: 25 }).status).toBe(
      'done',
    );
    expect(normalizedCheckIn(habit, '2026-11-16', { status: 'done', value: 25 }).status).toBe(
      'minimum',
    );
  });

  it('leaves check-ins without a value as they are', () => {
    const input = { status: 'minimum', value: null } as const;
    expect(normalizedCheckIn(habit, '2026-11-10', input)).toBe(input);
  });
});
