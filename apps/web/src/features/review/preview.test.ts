import type { HabitEntry } from '@habit/shared';
import { describe, expect, it } from 'vitest';
import { testHabit } from '../../test/mock-designer-api';
import { buildReviewPreview, enjoymentByHabit } from './preview';

function entry(habitId: string, date: string, status: HabitEntry['status'] = 'done'): HabitEntry {
  return {
    id: crypto.randomUUID(),
    habitId,
    date,
    status,
    value: null,
    note: null,
    skipReason: null,
    version: 1,
    createdAt: `${date}T08:00:00.000Z`,
    updatedAt: `${date}T08:00:00.000Z`,
  };
}

describe('buildReviewPreview', () => {
  // The fixture habit's default schedule is Mon/Wed/Fri — 3 due days in any full week.
  it('matches the week exactly done, with no earlier week to compare against', () => {
    const habit = testHabit({ startDate: '2026-10-01' });
    const dueDates = ['2026-11-16', '2026-11-18', '2026-11-20']; // Mon, Wed, Fri
    const entries = dueDates.map((date) => entry(habit.id, date));

    const preview = buildReviewPreview([habit], entries, [], '2026-11-16', {
      today: '2026-11-23',
      weekStartsOn: 1,
    });

    expect(preview.weekStart).toBe('2026-11-16');
    expect(preview.weekEnd).toBe('2026-11-22');
    expect(preview.inProgress).toBe(false);
    expect(preview.habitStats).toEqual([
      expect.objectContaining({
        habitId: habit.id,
        due: 3,
        done: 3,
        minimum: 0,
        skipped: 0,
        missed: 0,
        consistency: 1,
        recoveries: 0,
        slipUps: 0,
      }),
    ]);
    // The week before had no entries at all: every due day was missed, consistency 0.
    expect(preview.comparison).toEqual([{ habitId: habit.id, consistencyChange: 1 }]);
    expect(preview.suggestions[0]).toMatchObject({ habitId: habit.id, decision: 'keep' });
  });

  it('marks a week that hasn’t ended yet as in progress', () => {
    const habit = testHabit({ startDate: '2026-10-01' });
    const preview = buildReviewPreview([habit], [entry(habit.id, '2026-11-16')], [], '2026-11-16', {
      today: '2026-11-18',
      weekStartsOn: 1,
    });
    expect(preview.inProgress).toBe(true);
  });

  describe('how it felt', () => {
    // Mon/Wed/Fri: 2 of 3 done = 67%, so the rules say "keep".
    const steady = () => {
      const habit = testHabit({ startDate: '2026-10-01' });
      const entries = ['2026-11-16', '2026-11-18'].map((date) => entry(habit.id, date));
      return { habit, entries };
    };
    const preview = (felt: Parameters<typeof buildReviewPreview>[5]) => {
      const { habit, entries } = steady();
      return {
        habit,
        suggestion: buildReviewPreview(
          [habit],
          entries,
          [],
          '2026-11-16',
          { today: '2026-11-23', weekStartsOn: 1 },
          felt,
        ).suggestions[0],
      };
    };

    it('suggests redesign → attractive after two weeks of a chore', () => {
      const { habit } = steady();
      const { suggestion } = preview({
        thisWeek: { [habit.id]: 'chore' },
        lastWeek: { [habit.id]: 'chore' },
      });
      expect(suggestion).toMatchObject({ decision: 'redesign', lawToFix: 'attractive' });
    });

    it('keeps when only one of the two weeks felt like a chore', () => {
      const { habit } = steady();
      const { suggestion } = preview({
        thisWeek: { [habit.id]: 'chore' },
        lastWeek: { [habit.id]: 'ok' },
      });
      expect(suggestion?.decision).toBe('keep');
    });

    it('is unchanged without any answers', () => {
      expect(preview(undefined).suggestion?.decision).toBe('keep');
    });

    it('reads the answers of a list of decisions, leaving unanswered ones as null', () => {
      expect(
        enjoymentByHabit([
          { habitId: 'a', enjoyment: 'chore' },
          { habitId: 'b' },
          { habitId: 'c', enjoyment: null },
        ]),
      ).toEqual({ a: 'chore', b: null, c: null });
      expect(enjoymentByHabit(undefined)).toEqual({});
    });
  });
});
