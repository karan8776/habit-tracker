import { describe, expect, it } from 'vitest';
import { HabitInputSchema } from '../designer/schemas.js';
import { savedHabit, noPhoneInBed } from '../designer/fixtures.test-utils.js';
import { trackedHabit } from '../tracker/fixtures.test-utils.js';
import {
  dueDayLabel,
  firstDueDate,
  nextChance,
  recoveryActionSuggestion,
  suggestedThenResponse,
} from './text.js';

// November 2026: Mon 2, Wed 4, Fri 6, Sat 7, Mon 9.
const monWedFri = trackedHabit({
  schedule: { type: 'specificDays', days: [1, 3, 5] },
  startDate: '2026-11-02',
});

describe('next due day', () => {
  it('firstDueDate: the first due day on or after the date', () => {
    expect(firstDueDate(monWedFri, '2026-11-04')).toBe('2026-11-04');
    expect(firstDueDate(monWedFri, '2026-11-07')).toBe('2026-11-09');
  });

  it('none while the habit is paused', () => {
    const paused = trackedHabit({ pausePeriods: [{ from: '2026-11-05' }] });
    expect(firstDueDate(paused, '2026-11-06')).toBeUndefined();
  });

  it('nextChance: after the slip, but never before today', () => {
    // Slipped on Wednesday, logging it on Wednesday: Friday is next.
    expect(nextChance(monWedFri, { slipDate: '2026-11-04', today: '2026-11-04' })).toBe(
      '2026-11-06',
    );
    // Slipped on Monday, logging it on Wednesday (due): today.
    expect(nextChance(monWedFri, { slipDate: '2026-11-02', today: '2026-11-04' })).toBe(
      '2026-11-04',
    );
  });

  it('dueDayLabel', () => {
    expect(dueDayLabel('2026-11-04', '2026-11-04')).toBe('Today');
    expect(dueDayLabel('2026-11-05', '2026-11-04')).toBe('Tomorrow');
    expect(dueDayLabel('2026-11-09', '2026-11-04')).toBe('Next Monday');
    expect(dueDayLabel('2026-11-14', '2026-11-04')).toBe('On 14 Nov');
    expect(dueDayLabel(undefined, '2026-11-04')).toBe('Next time');
  });
});

describe('recoveryActionSuggestion (§3.2 step 4)', () => {
  it('“Next {due day}: {twoMinuteVersion} at {time} in {location}”', () => {
    const habit = monWedFri;
    expect(recoveryActionSuggestion(habit, { slipDate: '2026-11-06', today: '2026-11-06' })).toBe(
      'Next Monday: put on running shoes and step outside at 7:00 in the park',
    );
    expect(recoveryActionSuggestion(habit, { slipDate: '2026-11-04', today: '2026-11-05' })).toBe(
      'Tomorrow: put on running shoes and step outside at 7:00 in the park',
    );
  });

  it('a break habit gets its defence instead', () => {
    const habit = {
      ...savedHabit(noPhoneInBed),
      startDate: '2026-11-02',
      scheduleHistory: [{ from: '2026-11-02', schedule: { type: 'daily' as const } }],
    };
    expect(recoveryActionSuggestion(habit, { slipDate: '2026-11-04', today: '2026-11-04' })).toBe(
      'Tomorrow: charge the phone in the kitchen',
    );
  });

  it('never longer than the field allows', () => {
    const long = savedHabit(
      HabitInputSchema.parse({
        ...savedHabit(),
        design: {
          ...savedHabit().design,
          easy: { twoMinuteVersion: 'x'.repeat(120), frictionReducers: [] },
          obvious: {
            implementationIntention: { behavior: 'run', time: '07:00', location: 'y'.repeat(80) },
          },
        },
      }),
    );
    expect(
      recoveryActionSuggestion(long, { slipDate: '2026-12-01', today: '2026-12-01' }).length,
    ).toBeLessThanOrEqual(200);
  });
});

describe('suggestedThenResponse (§3.1)', () => {
  it('the 2-minute version, or a break habit’s friction', () => {
    expect(suggestedThenResponse(savedHabit())).toBe(
      'do the 2-minute version: put on running shoes and step outside',
    );
    expect(suggestedThenResponse(savedHabit(noPhoneInBed))).toBe('charge the phone in the kitchen');
  });
});
