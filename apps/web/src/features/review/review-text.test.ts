import type { WeeklyReview } from '@habit/shared';
import { describe, expect, it } from 'vitest';
import { testHabit } from '../../test/mock-designer-api';
import { latestRedesigns, unreviewedWeeks } from './review-text';

function testReview(overrides: Partial<WeeklyReview> = {}): WeeklyReview {
  return {
    id: crypto.randomUUID(),
    weekStart: '2026-11-16',
    status: 'completed',
    habitStats: [],
    identityVotes: [],
    reflection: { wins: '', challenges: '', lessons: '', identity: '' },
    decisions: [],
    focusNextWeek: 'Rest more',
    weekRating: null,
    version: 1,
    createdAt: '2026-11-22T20:00:00.000Z',
    updatedAt: '2026-11-22T20:00:00.000Z',
    completedAt: '2026-11-22T20:00:00.000Z',
    ...overrides,
  };
}

describe('unreviewedWeeks', () => {
  // Monday weeks, Sunday review day: 2026-11-23 is a Monday, so the current week's review day
  // (2026-11-29, Sunday) hasn't come yet on an earlier "today".
  const weekStartsOn = 1;
  const reviewDay = 0;

  it('does not offer the current week before its review day', () => {
    // 2026-11-24 is a Tuesday in the week starting Monday 2026-11-23; its review day (Sunday)
    // hasn't come yet.
    expect(unreviewedWeeks([], '2026-11-24', weekStartsOn, reviewDay)).not.toContain('2026-11-23');
  });

  it('offers the current week once its review day arrives', () => {
    expect(unreviewedWeeks([], '2026-11-29', weekStartsOn, reviewDay)).toContain('2026-11-23');
  });

  it('drops a week that ended before the given start (a brand-new account)', () => {
    // Without `since`, 2026-11-23 would be the only due week (its review day has just come);
    // with `since` set to the day after that week ends, nothing existed yet to review.
    const due = unreviewedWeeks([], '2026-11-29', weekStartsOn, reviewDay, '2026-11-30');
    expect(due).toEqual([]);
  });

  it('looks back up to 4 weeks, oldest first', () => {
    // 2026-12-20 is a Sunday: the current week started 2026-12-14, three weeks back is 2026-11-23.
    const due = unreviewedWeeks([], '2026-12-20', weekStartsOn, reviewDay);
    expect(due).toEqual(['2026-11-23', '2026-11-30', '2026-12-07', '2026-12-14']);
  });

  it('skips a week that already has a completed review', () => {
    const reviews = [testReview({ weekStart: '2026-11-30' })];
    const due = unreviewedWeeks(reviews, '2026-12-20', weekStartsOn, reviewDay);
    expect(due).toEqual(['2026-11-23', '2026-12-07', '2026-12-14']);
  });

  it('never looks more than 4 weeks back', () => {
    const due = unreviewedWeeks([], '2026-12-20', weekStartsOn, reviewDay);
    expect(due).not.toContain('2026-11-16');
  });
});

describe('latestRedesigns', () => {
  it('reads the most recently completed review, not an earlier one', () => {
    const habit = testHabit();
    const older = testReview({
      weekStart: '2026-11-09',
      decisions: [
        {
          habitId: habit.id,
          decision: 'redesign',
          lawToFix: 'obvious',
          note: null,
          enjoyment: null,
        },
      ],
    });
    const newer = testReview({
      weekStart: '2026-11-16',
      decisions: [
        { habitId: habit.id, decision: 'keep', lawToFix: null, note: null, enjoyment: null },
      ],
    });
    expect(latestRedesigns([older, newer], [habit])).toEqual([]);
  });

  it('flags an active habit the latest review marked for redesign', () => {
    const habit = testHabit();
    const review = testReview({
      decisions: [
        { habitId: habit.id, decision: 'redesign', lawToFix: 'easy', note: null, enjoyment: null },
      ],
    });
    expect(latestRedesigns([review], [habit])).toEqual([{ habit, lawToFix: 'easy' }]);
  });

  it('drops a redesign for a habit that is no longer active', () => {
    const habit = testHabit({ status: 'archived' });
    const review = testReview({
      decisions: [
        { habitId: habit.id, decision: 'redesign', lawToFix: 'easy', note: null, enjoyment: null },
      ],
    });
    expect(latestRedesigns([review], [habit])).toEqual([]);
  });

  it('ignores a draft review (only completed ones count)', () => {
    const habit = testHabit();
    const draft = testReview({
      status: 'draft',
      decisions: [
        { habitId: habit.id, decision: 'redesign', lawToFix: 'easy', note: null, enjoyment: null },
      ],
    });
    expect(latestRedesigns([draft], [habit])).toEqual([]);
  });
});
