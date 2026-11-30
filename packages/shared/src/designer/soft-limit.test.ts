import { describe, expect, it } from 'vitest';
import type { Habit } from './schemas.js';
import { exceedsNewHabitLimit, newHabits } from './soft-limit.js';

const today = '2026-11-30';
const habit = (startDate: string, status: Habit['status'] = 'active') => ({ startDate, status });

describe('newHabits', () => {
  it('counts active habits from the last 14 days, today included', () => {
    const found = newHabits(
      [habit('2026-11-30'), habit('2026-11-17'), habit('2026-11-16'), habit('2026-12-05')],
      today,
    );
    expect(found.map((h) => h.startDate)).toEqual(['2026-11-30', '2026-11-17', '2026-12-05']);
  });

  it('ignores paused and archived habits', () => {
    expect(newHabits([habit(today, 'paused'), habit(today, 'archived')], today)).toEqual([]);
  });
});

describe('exceedsNewHabitLimit', () => {
  it('warns when a fourth new habit would be added, not before', () => {
    const two = [habit(today), habit(today)];
    expect(exceedsNewHabitLimit(two, today)).toBe(false);
    expect(exceedsNewHabitLimit([...two, habit('2026-11-20')], today)).toBe(true);
  });

  it('does not count old habits', () => {
    const old = Array.from({ length: 5 }, () => habit('2026-06-01'));
    expect(exceedsNewHabitLimit(old, today)).toBe(false);
  });
});
