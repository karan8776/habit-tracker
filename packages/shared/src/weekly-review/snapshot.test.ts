import { describe, expect, it } from 'vitest';
import { weekRange } from '../dates.js';
import { HABIT_ID } from '../designer/fixtures.test-utils.js';
import { slip } from '../slip-ups/fixtures.test-utils.js';
import { log, trackedHabit } from '../tracker/fixtures.test-utils.js';
import { buildWeekSnapshot, compareWithPreviousWeek } from './snapshot.js';

const WEEK = weekRange('2026-11-02', 1); // Mon 2 Nov – Sun 8 Nov 2026
const AFTER_WEEK = '2026-11-16'; // two Mondays later: every period in and after WEEK has settled

describe('buildWeekSnapshot', () => {
  it('counts a daily habit’s due days, done/minimum/missed and consistency for the week', () => {
    const habit = trackedHabit();
    const entries = log('2026-11-02', 'ddmdxdd'); // 5 done, 1 minimum, 1 missed (x = explicit miss)
    const snapshot = buildWeekSnapshot([habit], entries, [], WEEK, { today: AFTER_WEEK });

    expect(snapshot.habitStats).toEqual([
      expect.objectContaining({
        habitId: HABIT_ID,
        habitName: habit.name,
        due: 7,
        done: 5,
        minimum: 1,
        skipped: 0,
        missed: 1,
        consistency: 6 / 7,
      }),
    ]);
  });

  it('leaves an in-progress week’s later days out entirely, rather than marking them missed', () => {
    const habit = trackedHabit();
    const entries = log('2026-11-02', 'dd'); // only Mon and Tue logged
    const snapshot = buildWeekSnapshot([habit], entries, [], WEEK, { today: '2026-11-04' }); // Wed, pending

    expect(snapshot.habitStats[0]).toEqual(
      expect.objectContaining({ due: 2, done: 2, minimum: 0, missed: 0 }),
    );
  });

  it('uses the pro-rated weekly target for a timesPerWeek habit, not a count of 1', () => {
    const habit = trackedHabit({ schedule: { type: 'timesPerWeek', times: 3 } });
    const entries = log('2026-11-02', 'd.d....'); // 2 of 3, week over
    const snapshot = buildWeekSnapshot([habit], entries, [], WEEK, { today: AFTER_WEEK });

    expect(snapshot.habitStats[0]).toEqual(
      expect.objectContaining({ due: 3, done: 2, minimum: 0, missed: 1, consistency: 2 / 3 }),
    );
  });

  it('counts a recovery even when the next due day falls in the following week', () => {
    const habit = trackedHabit();
    // No entries all week (every due day is an implied miss), then Monday (next week) done.
    const entries = log('2026-11-09', 'd');
    const snapshot = buildWeekSnapshot([habit], entries, [], WEEK, { today: AFTER_WEEK });

    // All 7 days of the week are misses; only the last one is followed by a completion.
    expect(snapshot.habitStats[0]).toEqual(expect.objectContaining({ missed: 7, recoveries: 1 }));
  });

  it('counts only the slip-ups logged within the week', () => {
    const habit = trackedHabit();
    const slipUps = [slip('2026-11-05'), slip('2026-11-09')]; // one inside, one after
    const snapshot = buildWeekSnapshot([habit], [], slipUps, WEEK, { today: AFTER_WEEK });

    expect(snapshot.habitStats[0]!.slipUps).toBe(1);
  });

  it('tallies identity votes cast in the week, per identity', () => {
    const habit = trackedHabit({ identityId: 'id-1' });
    const entries = log('2026-11-02', 'dd');
    const snapshot = buildWeekSnapshot([habit], entries, [], WEEK, { today: AFTER_WEEK });

    expect(snapshot.identityVotes).toEqual([{ identityId: 'id-1', votes: 2 }]);
  });
});

describe('compareWithPreviousWeek', () => {
  it('is the consistency delta when both weeks had something due', () => {
    const current = [{ habitId: HABIT_ID, due: 7, consistency: 1 } as never];
    const previous = [{ habitId: HABIT_ID, due: 7, consistency: 0.5 } as never];
    expect(compareWithPreviousWeek(current, previous)).toEqual([
      { habitId: HABIT_ID, consistencyChange: 0.5 },
    ]);
  });

  it('is null for a habit with no previous week to compare to', () => {
    const current = [{ habitId: HABIT_ID, due: 7, consistency: 1 } as never];
    expect(compareWithPreviousWeek(current, [])).toEqual([
      { habitId: HABIT_ID, consistencyChange: null },
    ]);
  });

  it('is null when either week had nothing due', () => {
    const current = [{ habitId: HABIT_ID, due: 0, consistency: 0 } as never];
    const previous = [{ habitId: HABIT_ID, due: 7, consistency: 0.5 } as never];
    expect(compareWithPreviousWeek(current, previous)).toEqual([
      { habitId: HABIT_ID, consistencyChange: null },
    ]);
  });
});
