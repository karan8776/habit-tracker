/* Test fixtures for the designer (not part of the build: see tsconfig.build.json). */
import { newHabit } from './habit-changes.js';
import { type Habit, HabitInputSchema } from './schemas.js';

/** A complete, valid build habit: the Habit Card example in the module spec. */
export const morningRun = {
  kind: 'build',
  name: 'Morning run',
  icon: '🏃',
  color: 'teal',
  design: {
    obvious: {
      implementationIntention: { behavior: 'run 2 km', time: '07:00', location: 'the park' },
      habitStack: { anchor: 'I pour my morning coffee' },
      environmentCue: 'Shoes and clothes by the door',
    },
    attractive: { temptationBundle: 'I only listen to my favourite podcast while running' },
    easy: {
      twoMinuteVersion: 'Put on running shoes and step outside',
      frictionReducers: ['Lay out clothes the night before'],
    },
    satisfying: { immediateReward: 'Smoothie after' },
  },
  schedule: { type: 'specificDays', days: [1, 3, 5] },
  measure: { type: 'count', target: 2, unit: 'km' },
  startDate: '2026-12-01',
} as const;

/** A valid break habit. */
export const noPhoneInBed = {
  kind: 'break',
  name: 'No phone in bed',
  icon: '📵',
  design: { obvious: { environmentCue: 'Charge the phone in the kitchen' } },
  schedule: { type: 'daily' },
  measure: { type: 'check' },
  startDate: '2026-12-01',
} as const;

export const HABIT_ID = '0f5c6f5e-2b1c-4c1d-9a5e-6f7a8b9c0d1e';

/** A saved habit record built from an input fixture. */
export function savedHabit(input: unknown = morningRun, overrides: Partial<Habit> = {}): Habit {
  return {
    ...newHabit(HABIT_ID, HabitInputSchema.parse(input), {
      sortOrder: 0,
      now: '2026-11-29T08:00:00.000Z',
    }),
    ...overrides,
  };
}
