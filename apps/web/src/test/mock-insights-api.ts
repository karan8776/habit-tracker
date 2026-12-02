import type { Insights } from '@habit/shared';
import type { MockRoute } from './mock-api';

const HABIT_ID = '3b1f0a44-6a3e-4b8e-9d61-2f0c1d7e9a30';

export const testInsights = (overrides: Partial<Insights> = {}): Insights => ({
  days: 90,
  from: '2026-09-03',
  to: '2026-12-01',
  overall: {
    rate: 0.8,
    completed: 40,
    due: 50,
    full: 30,
    minimum: 10,
    fullShare: 0.75,
    slips: 3,
    recoveryRate: 0.5,
  },
  weeks: [
    { weekStart: '2026-11-09', rate: 0.6, due: 7 },
    { weekStart: '2026-11-16', rate: 0.8, due: 7 },
    { weekStart: '2026-11-23', rate: 1, due: 7 },
  ],
  weekdays: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday: weekday as 0,
    rate: weekday === 1 ? 0.4 : weekday === 6 ? 1 : 0.8,
    due: 6,
    completed: weekday === 1 ? 2 : weekday === 6 ? 6 : 5,
  })),
  bestWeekday: 6,
  worstWeekday: 1,
  dayParts: [
    { part: 'morning', rate: 0.9, periods: 20, due: 20, completed: 18 },
    { part: 'afternoon', rate: null, periods: 0, due: 0, completed: 0 },
    { part: 'evening', rate: 0.5, periods: 10, due: 10, completed: 5 },
  ],
  bestDayPart: 'morning',
  worstDayPart: 'evening',
  habits: [
    { habitId: HABIT_ID, name: 'Morning run', rate: 0.8, due: 50, full: 30, minimum: 10, slips: 3 },
  ],
  plans: {
    used: 2,
    worked: 1,
    rate: 0.5,
    items: [
      {
        planId: '5d1e2f3a-4b5c-4d6e-8f70-8192a3b4c5d6',
        habitName: 'Morning run',
        category: 'time',
        ifTrigger: 'I’m running late',
        thenResponse: 'do the 2-minute version at lunch',
        used: 2,
        worked: 1,
        rate: 0.5,
      },
    ],
  },
  ...overrides,
});

/** `GET /insights` for any window, answering with `data` (its `days` follows the request). */
export function insightsRoutes(data: Insights = testInsights()) {
  const routes: Record<string, MockRoute> = {
    'GET /insights': ({ query }) => ({ body: { ...data, days: Number(query.get('days') ?? 90) } }),
  };
  return routes;
}
