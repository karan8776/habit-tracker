import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  addDays,
  ApiErrorBodySchema,
  HabitListResponseSchema,
  WeeklyReviewSchema,
  weekRange,
} from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './create-test-app.js';
import { API, bearer, registerUser, type TestDevice } from './helpers/auth.js';
import { buildHabitBody, createHabit, daysAgo, today } from './helpers/designer.js';
import {
  completeReview,
  getReview,
  listReviews,
  previewReview,
  putDraft,
  saveDraft,
} from './helpers/reviews.js';
import { logSlip } from './helpers/slip-ups.js';
import { checkIn } from './helpers/tracker.js';
import { expectUserIsolation } from './helpers/user-isolation.js';

const errorBody = (res: { body: unknown }) => ApiErrorBodySchema.parse(res.body).error;

/** A Monday–Sunday week that is fully in the past, however the test is run. */
const lastFullWeek = () => weekRange(daysAgo(10), 1);

/** A daily check habit that started well before `week`. */
const dailyCheck = (overrides: Record<string, unknown> = {}) =>
  buildHabitBody({
    schedule: { type: 'daily' },
    measure: { type: 'check' },
    startDate: daysAgo(30),
    ...overrides,
  });

describe('Weekly Review', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /reviews/:weekStart/preview', () => {
    it('computes due/done/minimum/missed and consistency from the week’s real check-ins', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device, dailyCheck());
      const week = lastFullWeek();
      const statuses = ['done', 'done', 'done', 'done', 'done', 'minimum', 'missed'];
      for (let i = 0; i < 7; i++) {
        await checkIn(app, device, habit.id, addDays(week.start, i), { status: statuses[i] });
      }

      const preview = await previewReview(app, device, week.start);
      expect(preview).toMatchObject({
        weekStart: week.start,
        weekEnd: week.end,
        inProgress: false,
      });
      expect(preview.habitStats).toEqual([
        expect.objectContaining({
          habitId: habit.id,
          habitName: habit.name,
          due: 7,
          done: 5,
          minimum: 1,
          skipped: 0,
          missed: 1,
          consistency: 6 / 7,
        }),
      ]);
      expect(preview.suggestions[0]).toMatchObject({ habitId: habit.id, decision: 'keep' });
    });

    it('marks the current week in progress and counts only the days so far', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device, dailyCheck());
      const thisWeek = weekRange(today(), 1);
      await checkIn(app, device, habit.id, today(), { status: 'done' });

      const preview = await previewReview(app, device, thisWeek.start);
      expect(preview.inProgress).toBe(true);
      expect(preview.habitStats[0]!.due).toBeLessThanOrEqual(7);
    });

    it('flags an obstacle category once 3 slips in the week share it', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device, dailyCheck());
      const week = lastFullWeek();
      for (let i = 0; i < 3; i++) {
        await logSlip(app, device, habit.id, { date: addDays(week.start, i), category: 'time' });
      }

      const preview = await previewReview(app, device, week.start);
      expect(preview.suggestions[0]).toMatchObject({ habitId: habit.id, obstacleCategory: 'time' });
    });
  });

  describe('PUT /reviews/:weekStart (draft)', () => {
    it('the first save creates it (201) without If-Match; later saves need it', async () => {
      const device = await registerUser(app);
      const week = lastFullWeek();
      const created = await saveDraft(app, device, week.start, { focusNextWeek: 'Rest more' });
      expect(created).toMatchObject({ status: 'draft', focusNextWeek: 'Rest more', version: 1 });

      const noHeader = await putDraft(app, device, week.start, { focusNextWeek: 'Still resting' });
      expect(noHeader.status).toBe(428);
      expect(errorBody(noHeader).code).toBe('PRECONDITION_REQUIRED');

      const stale = await putDraft(app, device, week.start, { focusNextWeek: 'x' }, 99);
      expect(stale.status).toBe(409);
      expect(errorBody(stale)).toMatchObject({ code: 'VERSION_CONFLICT', current: { version: 1 } });

      const updated = await saveDraft(app, device, week.start, { focusNextWeek: 'Updated' }, 1);
      expect(updated).toMatchObject({ focusNextWeek: 'Updated', version: 2 });
      expect(await getReview(app, device, week.start)).toEqual(updated);
    });

    it('survives being read back (a draft resumed on another device)', async () => {
      const device = await registerUser(app);
      const week = lastFullWeek();
      await saveDraft(app, device, week.start, {
        reflection: { wins: 'Ran every day' },
        focusNextWeek: 'Sleep earlier',
        weekRating: 4,
      });

      const read = await getReview(app, device, week.start);
      expect(read.reflection).toMatchObject({ wins: 'Ran every day', challenges: '' });
      expect(read.focusNextWeek).toBe('Sleep earlier');
      expect(read.weekRating).toBe(4);
    });
  });

  describe('POST /reviews/:weekStart/complete (one transaction)', () => {
    it('requires a decision for every active habit, and a focus for next week', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device, dailyCheck());
      const week = lastFullWeek();
      const draft = await saveDraft(app, device, week.start, {});

      const noDecision = await completeReview(
        app,
        device,
        week.start,
        { focusNextWeek: 'x', today: today() },
        draft.version,
      );
      expect(noDecision.status).toBe(400);
      expect(errorBody(noDecision).details?.[0]?.path).toBe('decisions');

      const noFocus = await completeReview(
        app,
        device,
        week.start,
        { decisions: [{ habitId: habit.id, decision: 'keep' }], today: today() },
        draft.version,
      );
      expect(noFocus.status).toBe(400);
      expect(errorBody(noFocus).details?.[0]?.path).toBe('focusNextWeek');
    });

    it('404s when nothing was ever drafted for the week', async () => {
      const device = await registerUser(app);
      const res = await completeReview(
        app,
        device,
        lastFullWeek().start,
        { focusNextWeek: 'x', today: today() },
        1,
      );
      expect(res.status).toBe(404);
    });

    it('applies every decision to its habit, in one transaction, and freezes the snapshot', async () => {
      const device = await registerUser(app);
      const week = lastFullWeek();
      const [keep, pause, archive, levelUp, scaleDown, redesign] = await Promise.all([
        createHabit(app, device, dailyCheck()),
        createHabit(app, device, dailyCheck()),
        createHabit(app, device, dailyCheck()),
        // These two need a count measure, to match the new target the decision picks below.
        createHabit(app, device, buildHabitBody({ startDate: daysAgo(30) })),
        createHabit(app, device, buildHabitBody({ startDate: daysAgo(30) })),
        createHabit(app, device, dailyCheck()),
      ]);
      for (const habit of [keep, pause, archive, levelUp, scaleDown, redesign]) {
        await checkIn(app, device, habit.id, addDays(week.start, 0), { status: 'done' });
      }
      const draft = await saveDraft(app, device, week.start, {});

      const decisions = [
        { habitId: keep.id, decision: 'keep' },
        { habitId: pause.id, decision: 'pause' },
        { habitId: archive.id, decision: 'archive' },
        {
          habitId: levelUp.id,
          decision: 'level-up',
          measure: { type: 'count', target: 4, unit: 'km' },
          fullVersion: 'Run 4 km',
        },
        {
          habitId: scaleDown.id,
          decision: 'scale-down',
          measure: { type: 'count', target: 1, unit: 'km' },
        },
        { habitId: redesign.id, decision: 'redesign', lawToFix: 'easy' },
      ];

      const completed = await completeReview(
        app,
        device,
        week.start,
        { decisions, focusNextWeek: 'Keep it steady', weekRating: 4, today: today() },
        draft.version,
      ).expect(200);

      expect(completed.body).toMatchObject({
        status: 'completed',
        focusNextWeek: 'Keep it steady',
        weekRating: 4,
        version: 2,
      });
      expect(completed.body.completedAt).toBeTruthy();
      expect(completed.body.habitStats).toHaveLength(6);
      expect(completed.body.decisions).toEqual(
        expect.arrayContaining([
          {
            habitId: redesign.id,
            decision: 'redesign',
            lawToFix: 'easy',
            note: null,
            enjoyment: null,
          },
        ]),
      );

      const habits = await listHabits(app, device);
      expect(habits.find((h) => h.id === pause.id)).toMatchObject({ status: 'paused' });
      expect(habits.find((h) => h.id === archive.id)).toMatchObject({ status: 'archived' });
      expect(habits.find((h) => h.id === levelUp.id)).toMatchObject({
        level: 2,
        measure: { type: 'count', target: 4, unit: 'km' },
        fullVersion: 'Run 4 km',
      });
      expect(habits.find((h) => h.id === scaleDown.id)).toMatchObject({
        level: 1,
        measure: { type: 'count', target: 1, unit: 'km' },
      });
      expect(habits.find((h) => h.id === redesign.id)).toMatchObject({ status: 'active' });
      expect(habits.find((h) => h.id === keep.id)).toMatchObject({ status: 'active', level: 1 });
    });

    it('can’t be completed twice, and its draft can’t be saved over afterwards', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device, dailyCheck());
      const week = lastFullWeek();
      const draft = await saveDraft(app, device, week.start, {});
      await completeReview(
        app,
        device,
        week.start,
        {
          decisions: [{ habitId: habit.id, decision: 'keep' }],
          focusNextWeek: 'x',
          today: today(),
        },
        draft.version,
      ).expect(200);

      const again = await completeReview(
        app,
        device,
        week.start,
        {
          decisions: [{ habitId: habit.id, decision: 'keep' }],
          focusNextWeek: 'x',
          today: today(),
        },
        2,
      );
      expect(again.status).toBe(409);

      const draftAfter = await putDraft(app, device, week.start, { focusNextWeek: 'y' }, 2);
      expect(draftAfter.status).toBe(409);
    });

    it('a scale-down can’t switch the measure’s type', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device, buildHabitBody()); // a count measure
      const week = lastFullWeek();
      const draft = await saveDraft(app, device, week.start, {});

      const res = await completeReview(
        app,
        device,
        week.start,
        {
          decisions: [{ habitId: habit.id, decision: 'scale-down', measure: { type: 'check' } }],
          focusNextWeek: 'x',
          today: today(),
        },
        draft.version,
      );
      expect(res.status).toBe(400);
    });
  });

  describe('GET /reviews (history)', () => {
    it('lists completed reviews newest first', async () => {
      const device = await registerUser(app);
      const habit = await createHabit(app, device, dailyCheck());
      const weeks = [lastFullWeek(), weekRange(daysAgo(17), 1), weekRange(daysAgo(24), 1)];
      for (const week of weeks) {
        const draft = await saveDraft(app, device, week.start, {});
        await completeReview(
          app,
          device,
          week.start,
          {
            decisions: [{ habitId: habit.id, decision: 'keep' }],
            focusNextWeek: 'x',
            today: today(),
          },
          draft.version,
        ).expect(200);
      }

      const { items } = await listReviews(app, device);
      expect(items.map((r) => r.weekStart)).toEqual(
        weeks
          .map((w) => w.start)
          .sort()
          .reverse(),
      );
    });
  });

  describe('how it felt (enjoyment, WR-11)', () => {
    /** A steady habit (6 of 7 settled days): the Goldilocks rules say "keep". */
    async function steadyHabit(device: TestDevice, week: { start: string }) {
      const habit = await createHabit(app, device, dailyCheck());
      const statuses = ['done', 'done', 'done', 'done', 'done', 'minimum', 'missed'];
      for (let i = 0; i < 7; i++) {
        await checkIn(app, device, habit.id, addDays(week.start, i), { status: statuses[i] });
      }
      return habit;
    }
    const previousWeekOf = (week: { start: string }) => weekRange(addDays(week.start, -7), 1);

    /** Answers "how it felt" for one habit in a week's review, completing it if asked. */
    async function answer(
      device: TestDevice,
      week: { start: string },
      habitId: string,
      enjoyment: string | null,
      complete: boolean,
    ) {
      const draft = await saveDraft(app, device, week.start, {
        decisions: [{ habitId, decision: 'keep', enjoyment }],
      });
      if (!complete) return draft;
      const res = await completeReview(
        app,
        device,
        week.start,
        {
          decisions: [{ habitId, decision: 'keep', enjoyment }],
          focusNextWeek: 'Keep going',
          today: today(),
        },
        draft.version,
      ).expect(200);
      return WeeklyReviewSchema.parse(res.body);
    }

    it('saves the answer in the draft, and reads one saved without it as not answered', async () => {
      const device = await registerUser(app);
      const week = lastFullWeek();
      const habit = await steadyHabit(device, week);

      const saved = await answer(device, week, habit.id, 'enjoyable', false);
      expect(saved.decisions).toEqual([expect.objectContaining({ enjoyment: 'enjoyable' })]);

      const other = lastFullWeek();
      const bare = await saveDraft(app, device, addDays(other.start, -14), {
        decisions: [{ habitId: habit.id, decision: 'keep' }],
      });
      expect(bare.decisions[0]?.enjoyment).toBeNull();
    });

    it('rejects an unknown answer (400)', async () => {
      const device = await registerUser(app);
      const week = lastFullWeek();
      const habit = await steadyHabit(device, week);
      const res = await putDraft(app, device, week.start, {
        decisions: [{ habitId: habit.id, decision: 'keep', enjoyment: 'amazing' }],
      });
      expect(res.status).toBe(400);
    });

    it('freezes the answer when the review is completed', async () => {
      const device = await registerUser(app);
      const week = lastFullWeek();
      const habit = await steadyHabit(device, week);
      const completed = await answer(device, week, habit.id, 'chore', true);
      expect(completed.status).toBe('completed');
      expect((await getReview(app, device, week.start)).decisions[0]?.enjoyment).toBe('chore');
    });

    it('suggests redesign → attractive after a chore this week and in last week’s completed review', async () => {
      const device = await registerUser(app);
      const week = lastFullWeek();
      const habit = await steadyHabit(device, week);
      await answer(device, previousWeekOf(week), habit.id, 'chore', true);
      await answer(device, week, habit.id, 'chore', false);

      const preview = await previewReview(app, device, week.start);
      expect(preview.suggestions[0]).toMatchObject({
        habitId: habit.id,
        decision: 'redesign',
        lawToFix: 'attractive',
      });
    });

    it('keeps when it felt like a chore only this week, or only last week', async () => {
      const device = await registerUser(app);
      const week = lastFullWeek();
      const habit = await steadyHabit(device, week);
      await answer(device, week, habit.id, 'chore', false);
      expect((await previewReview(app, device, week.start)).suggestions[0]?.decision).toBe('keep');

      await answer(device, previousWeekOf(week), habit.id, 'chore', true);
      await saveDraft(
        app,
        device,
        week.start,
        { decisions: [{ habitId: habit.id, decision: 'keep', enjoyment: 'ok' }] },
        1,
      );
      expect((await previewReview(app, device, week.start)).suggestions[0]?.decision).toBe('keep');
    });

    it('ignores last week’s answer while that review is still only a draft', async () => {
      const device = await registerUser(app);
      const week = lastFullWeek();
      const habit = await steadyHabit(device, week);
      await answer(device, previousWeekOf(week), habit.id, 'chore', false);
      await answer(device, week, habit.id, 'chore', false);
      expect((await previewReview(app, device, week.start)).suggestions[0]?.decision).toBe('keep');
    });

    it('never uses another user’s answers (user isolation)', async () => {
      const alice = await registerUser(app);
      const week = lastFullWeek();
      const alicesHabit = await steadyHabit(alice, week);
      await answer(alice, previousWeekOf(week), alicesHabit.id, 'chore', true);
      await answer(alice, week, alicesHabit.id, 'chore', false);

      const bob = await registerUser(app);
      const bobsHabit = await steadyHabit(bob, week);
      const bobs = await previewReview(app, bob, week.start);
      expect(bobs.suggestions).toEqual([
        expect.objectContaining({ habitId: bobsHabit.id, decision: 'keep' }),
      ]);
      const alices = await previewReview(app, alice, week.start);
      expect(alices.suggestions[0]).toMatchObject({ decision: 'redesign', lawToFix: 'attractive' });
    });
  });

  describe('user isolation', () => {
    it('another user gets 404 reading a review they never saved; it belongs to no one else', async () => {
      const alice = await registerUser(app);
      const week = lastFullWeek();
      const draft = await saveDraft(app, alice, week.start, { focusNextWeek: 'Alice’s focus' });
      const bob = await registerUser(app);

      await expectUserIsolation(app, {
        intruder: bob,
        requests: [(h) => h.get(`${API}/reviews/${week.start}`)],
        ownerStillSees: async () => {
          expect(await getReview(app, alice, week.start)).toEqual(draft);
        },
      });
      // Preview is always the caller's own data, computed fresh: nothing to leak, so Bob gets his
      // own (empty) preview for the same week, not Alice's — 200, not 404.
      await previewReview(app, bob, week.start);
    });

    it('a review decision can’t name another user’s habit (400, never touching the real one)', async () => {
      const alice = await registerUser(app);
      const alicesHabit = await createHabit(app, alice, dailyCheck());
      const bob = await registerUser(app);
      const week = lastFullWeek();
      const draft = await saveDraft(app, bob, week.start, {});

      const res = await completeReview(
        app,
        bob,
        week.start,
        {
          decisions: [{ habitId: alicesHabit.id, decision: 'archive' }],
          focusNextWeek: 'x',
          today: today(),
        },
        draft.version,
      );
      expect(res.status).toBe(400);
      const alicesHabits = await listHabits(app, alice);
      expect(alicesHabits.find((h) => h.id === alicesHabit.id)).toMatchObject({ status: 'active' });
    });
  });
});

async function listHabits(app: NestExpressApplication, device: TestDevice) {
  const res = await request(app.getHttpServer())
    .get(`${API}/habits`)
    .set('Authorization', bearer(device))
    .expect(200);
  return HabitListResponseSchema.parse(res.body).items;
}
