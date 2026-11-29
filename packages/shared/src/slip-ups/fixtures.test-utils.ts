/* Test fixtures for the Slip-up Planner (not part of the build: see tsconfig.build.json). */
import type { LocalDate } from '../dates.js';
import { HABIT_ID } from '../designer/fixtures.test-utils.js';
import type { ObstaclePlan, SlipUp } from './schemas.js';

export const PLAN_ID = '5d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6';

/** A saved if-then plan of the fixture habit. */
export function plan(overrides: Partial<ObstaclePlan> = {}): ObstaclePlan {
  return {
    id: PLAN_ID,
    habitId: HABIT_ID,
    category: 'time',
    ifTrigger: 'I’m running late in the morning',
    thenResponse: 'do the 2-minute version at lunch',
    timesUsed: 0,
    active: true,
    version: 1,
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
    ...overrides,
  };
}

let counter = 0;

/** A saved slip-up of the fixture habit. */
export function slip(date: LocalDate, overrides: Partial<SlipUp> = {}): SlipUp {
  counter += 1;
  return {
    id: `00000000-0000-4000-9000-${String(counter).padStart(12, '0')}`,
    habitId: HABIT_ID,
    date,
    category: 'time',
    whatHappened: 'Overslept',
    obstaclePlanId: null,
    planOutcome: 'no-plan',
    lawToStrengthen: null,
    recoveryAction: 'Tomorrow: put on running shoes at 7:00',
    newPlanCreated: null,
    version: 1,
    createdAt: `${date}T20:00:00.000Z`,
    updatedAt: `${date}T20:00:00.000Z`,
    ...overrides,
  };
}
