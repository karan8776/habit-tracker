import { describe, expect, it } from 'vitest';
import { testHabit } from '../../test/mock-designer-api';
import { checkInMessage, recoveryText, valueText } from './feedback';
import { quoteOfTheDay, QUOTES } from './quotes';

const build = testHabit();
const breakHabit = { ...build, kind: 'break' as const, name: 'No phone in bed' };

describe('checkInMessage', () => {
  it.each([
    [
      { status: 'done', streak: 13, identity: 'I am a runner' },
      '🔥 13 · +1 vote for I am a runner',
    ],
    [{ status: 'minimum', streak: 2 }, 'The 2-minute version counts. 🔥 2 · +1 vote'],
    [{ status: 'done', streak: 3, unit: 'week' }, '🔥 3 weeks · +1 vote'],
    [{ status: 'done', streak: 1, unit: 'week' }, '🔥 1 week · +1 vote'],
    [
      { status: 'done', streak: 0, week: { completions: 2, target: 3, reached: false } },
      '2 / 3 this week · +1 vote',
    ],
    [{ status: 'skipped', streak: 4 }, 'Skipped. Planned rest doesn’t break your streak.'],
  ] as const)('%o → %s', (input, expected) => {
    expect(
      checkInMessage({
        habit: build,
        unit: 'day',
        ...input,
        week: 'week' in input ? { weekStart: '', weekEnd: '', ...input.week } : undefined,
      }),
    ).toBe(expected);
  });

  it('a slip is met kindly, never with “failed”', () => {
    const message = checkInMessage({ habit: breakHabit, status: 'missed', streak: 0, unit: 'day' });
    expect(message).toMatch(/One slip doesn’t undo your progress/);
    expect(message).not.toMatch(/fail/i);
  });
});

describe('recoveryText', () => {
  const missed = (start: string, kind: 'day' | 'week' = 'day') => ({
    state: 'missed-once' as const,
    missedInRow: 1,
    lastMissed: { kind, start, end: start, days: [start] },
  });

  it('names the missed day: yesterday, a weekday this week, or last week', () => {
    expect(recoveryText(build, missed('2026-11-09'), '2026-11-10').message).toMatch(
      /^You missed “Morning run” yesterday\. Do the 2-minute version today: Put on running shoes\.$/,
    );
    expect(recoveryText(build, missed('2026-11-06'), '2026-11-10').message).toMatch(/on Friday/);
    expect(recoveryText(build, missed('2026-11-02', 'week'), '2026-11-10').message).toMatch(
      /last week/,
    );
  });

  it('a slip-up’s saved recovery action replaces the generic 2-minute text (Module 3 §3.3)', () => {
    const action = 'Today at lunch: shoes on, 5-minute walk';
    expect(recoveryText(build, missed('2026-11-09'), '2026-11-10', action)).toEqual({
      title: 'Never miss twice',
      message: `You missed “Morning run” yesterday. Your next step: ${action}`,
    });
    expect(
      recoveryText(build, { ...missed('2026-11-09'), state: 'missed-twice' }, '2026-11-10', action),
    ).toEqual({
      title: 'Restart small',
      message: `Missing twice is the start of a new habit, so restart small. Your next step: ${action}`,
    });
  });

  it('break habits: “stay clean today”; twice: restart small', () => {
    expect(recoveryText(breakHabit, missed('2026-11-09'), '2026-11-10').message).toMatch(
      /You slipped on “No phone in bed” yesterday\. .* stay clean today\./,
    );
    expect(
      recoveryText(build, { ...missed('2026-11-09'), state: 'missed-twice' }, '2026-11-10'),
    ).toEqual({
      title: 'Restart small',
      message:
        'Missing twice is the start of a new habit. Restart small today: Put on running shoes.',
    });
  });
});

describe('valueText and quotes', () => {
  it('shows a value against its target', () => {
    expect(valueText({ type: 'count', target: 20, unit: 'push-ups' }, 12)).toBe('12 / 20 push-ups');
    expect(valueText({ type: 'duration', targetMinutes: 30 }, null)).toBe('30 min');
    expect(valueText({ type: 'check' }, null)).toBeUndefined();
  });

  it('rotates the quote by day', () => {
    expect(quoteOfTheDay('2026-01-01')).toBe(QUOTES[0]);
    expect(quoteOfTheDay('2026-01-02')).toBe(QUOTES[1]);
    expect(quoteOfTheDay('2025-12-31')).toBe(QUOTES.at(-1));
  });
});
