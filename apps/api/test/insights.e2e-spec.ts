import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiErrorBodySchema, InsightsSchema, weekdayOf } from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './create-test-app.js';
import { API, bearer, registerUser, type TestDevice } from './helpers/auth.js';
import { breakHabitBody, buildHabitBody, createHabit, daysAgo } from './helpers/designer.js';
import { createPlan, logSlip } from './helpers/slip-ups.js';
import { checkIn } from './helpers/tracker.js';

const errorBody = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error;

const dailyCheck = (overrides: Record<string, unknown> = {}) =>
  buildHabitBody({
    schedule: { type: 'daily' },
    measure: { type: 'check' },
    startDate: daysAgo(40),
    ...overrides,
  });

describe('Insights', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());
  const insights = async (device: TestDevice, query = '') => {
    const res = await http()
      .get(`${API}/insights${query}`)
      .set('Authorization', bearer(device))
      .expect(200);
    return InsightsSchema.parse(res.body);
  };

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires an access token', async () => {
    await http().get(`${API}/insights`).expect(401);
  });

  it('is empty for a new user', async () => {
    const result = await insights(await registerUser(app));
    expect(result.days).toBe(90);
    expect(result.overall).toMatchObject({ rate: null, due: 0, completed: 0, slips: 0 });
    expect(result.habits).toEqual([]);
    expect(result.weeks).toEqual([]);
    expect(result.bestWeekday).toBeNull();
  });

  it('counts the real check-ins: full vs minimum, misses, and per-habit rows', async () => {
    const device = await registerUser(app);
    const habit = await createHabit(app, device, dailyCheck());
    // Ten finished days (10…1 days ago): 6 done, 2 minimum, 2 missed (the two oldest).
    const statuses = [
      'missed',
      'missed',
      'done',
      'done',
      'minimum',
      'done',
      'done',
      'minimum',
      'done',
      'done',
    ];
    for (const [index, status] of statuses.entries()) {
      await checkIn(app, device, habit.id, daysAgo(10 - index), { status });
    }
    const result = await insights(device, '?days=30');
    // Days before the ten logged are also "missed" (a build habit's unlogged day is a miss).
    expect(result.overall).toMatchObject({ full: 6, minimum: 2, completed: 8 });
    expect(result.overall.fullShare).toBeCloseTo(6 / 8);
    expect(result.habits).toEqual([
      expect.objectContaining({ habitId: habit.id, name: habit.name, full: 6, minimum: 2 }),
    ]);
    expect(result.weekdays).toHaveLength(7);
    expect(result.weekdays.reduce((sum, day) => sum + day.completed, 0)).toBe(8);
    expect(result.weeks.length).toBeGreaterThan(0);
    expect(weekdayOf(result.to)).toBeGreaterThanOrEqual(0);
  });

  it('reports how the if-then plans worked, in the plan’s own words', async () => {
    const device = await registerUser(app);
    const habit = await createHabit(app, device, dailyCheck());
    const plan = await createPlan(app, device, habit.id);
    await logSlip(app, device, habit.id, {
      date: daysAgo(3),
      obstaclePlanId: plan.id,
      planOutcome: 'used-worked',
    });
    await logSlip(app, device, habit.id, {
      date: daysAgo(2),
      obstaclePlanId: plan.id,
      planOutcome: 'used-failed',
    });
    const result = await insights(device);
    expect(result.overall.slips).toBe(2);
    expect(result.plans).toMatchObject({ used: 2, worked: 1, rate: 0.5 });
    expect(result.plans.items).toEqual([
      expect.objectContaining({
        planId: plan.id,
        habitName: habit.name,
        ifTrigger: plan.ifTrigger,
        used: 2,
        worked: 1,
      }),
    ]);
  });

  describe('time of day (IN-7)', () => {
    /** A daily check habit planned for `time`, started 10 days ago so every day is settled. */
    const plannedAt = (time: string) =>
      dailyCheck({
        startDate: daysAgo(10),
        design: {
          obvious: {
            implementationIntention: { behavior: 'do it', time, location: 'at home' },
            environmentCue: 'A cue',
          },
          easy: { twoMinuteVersion: 'Two minutes' },
        },
      });

    it('groups habits by their planned time and names the strongest and hardest part', async () => {
      const device = await registerUser(app);
      const morning = await createHabit(app, device, plannedAt('07:00'));
      const evening = await createHabit(app, device, plannedAt('21:00'));
      const breaking = await createHabit(app, device, breakHabitBody({ startDate: daysAgo(10) }));
      for (let ago = 10; ago >= 1; ago--) {
        await checkIn(app, device, morning.id, daysAgo(ago), { status: 'done' });
        await checkIn(app, device, evening.id, daysAgo(ago), {
          status: ago <= 3 ? 'done' : 'missed',
        });
      }

      const result = await insights(device, '?days=30');
      expect(result.dayParts.map((part) => part.part)).toEqual(['morning', 'afternoon', 'evening']);
      expect(result.dayParts[0]).toMatchObject({ rate: 1, periods: 10, due: 10, completed: 10 });
      expect(result.dayParts[1]).toMatchObject({ rate: null, periods: 0 });
      expect(result.dayParts[2]).toMatchObject({ rate: 0.3, periods: 10, completed: 3 });
      expect(result.bestDayPart).toBe('morning');
      expect(result.worstDayPart).toBe('evening');
      // The habit being broken has no planned time: it counts in the totals, not in any part.
      expect(result.habits.map((habit) => habit.habitId)).toContain(breaking.id);
      expect(result.dayParts.reduce((sum, part) => sum + part.periods, 0)).toBe(20);
    });

    it('is empty for a user with no timed habit, and never uses another user’s habits', async () => {
      const alice = await registerUser(app);
      await createHabit(app, alice, plannedAt('07:00'));
      const bob = await registerUser(app);
      const result = await insights(bob);
      expect(result.dayParts.every((part) => part.periods === 0 && part.rate === null)).toBe(true);
      expect(result.bestDayPart).toBeNull();
      expect(result.worstDayPart).toBeNull();
    });
  });

  it('only uses the window asked for', async () => {
    const device = await registerUser(app);
    const habit = await createHabit(app, device, dailyCheck());
    await logSlip(app, device, habit.id, { date: daysAgo(20) });
    expect((await insights(device, '?days=30')).overall.slips).toBe(1);
    expect((await insights(device, '?days=30')).from).toBe(daysAgo(29));
  });

  it('rejects a window that is not offered', async () => {
    const device = await registerUser(app);
    const res = await http()
      .get(`${API}/insights?days=45`)
      .set('Authorization', bearer(device))
      .expect(400);
    expect(errorBody(res).code).toBe('VALIDATION_FAILED');
  });

  it('is scoped to the caller: one user’s data never reaches another’s dashboard', async () => {
    const alice = await registerUser(app);
    const bob = await registerUser(app);
    const habit = await createHabit(app, alice, dailyCheck());
    await checkIn(app, alice, habit.id, daysAgo(1));
    await logSlip(app, alice, habit.id, { date: daysAgo(1) });

    expect((await insights(alice)).habits).toHaveLength(1);
    const theirs = await insights(bob);
    expect(theirs.habits).toEqual([]);
    expect(theirs.overall).toMatchObject({ due: 0, completed: 0, slips: 0 });
  });
});
