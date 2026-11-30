import { describe, expect, it } from 'vitest';
import { testHabit } from '../../test/mock-designer-api';
import { testEntry } from '../../test/mock-tracker-api';
import { habitWeek, heatmapWeeks, isEditableDay } from './heatmap';

// Monday, Wednesday and Friday, from Sunday 1 November 2026. Today: Wednesday 18 November.
const habit = testHabit({ measure: { type: 'check' } });
const today = '2026-11-18';

describe('heatmapWeeks', () => {
  it('ends with the week of today, each week starting on the user’s first weekday', () => {
    const monday = heatmapWeeks(habit, [], { today, weekStartsOn: 1, weeks: 3 });
    expect(monday.map((week) => week.start)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16']);
    expect(monday.every((week) => week.days.length === 7)).toBe(true);

    const sunday = heatmapWeeks(habit, [], { today, weekStartsOn: 0, weeks: 2 });
    expect(sunday.map((week) => week.start)).toEqual(['2026-11-08', '2026-11-15']);
    expect(sunday[1]!.days.map((day) => day.date)).toContain(today);
  });

  it('reads each day with the shared rules: due or not, logged, missed, or still to come', () => {
    const entries = [testEntry(habit.id, '2026-11-16', 'done')];
    const [week] = heatmapWeeks(habit, entries, { today, weekStartsOn: 1, weeks: 1 });
    expect(week!.days.map((day) => day.status)).toEqual([
      'done', // Mon 16
      'not-due', // Tue
      'pending', // Wed 18, today
      'not-due', // Thu
      'future', // Fri: due, but still to come
      'not-due',
      'not-due',
    ]);
    expect(habitWeek(habit, entries, '2026-11-09', today).days.map(({ status }) => status)).toEqual(
      ['missed', 'not-due', 'missed', 'not-due', 'missed', 'not-due', 'not-due'],
    );
  });

  it('only due days that aren’t in the future can be edited', () => {
    expect(isEditableDay('missed')).toBe(true);
    expect(isEditableDay('pending')).toBe(true);
    expect(isEditableDay('open')).toBe(true);
    expect(isEditableDay('not-due')).toBe(false);
    expect(isEditableDay('future')).toBe(false);
  });
});
