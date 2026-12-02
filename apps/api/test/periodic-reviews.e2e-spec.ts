import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  addDays,
  ApiErrorBodySchema,
  PeriodicReviewListSchema,
  PeriodicReviewSchema,
  periodOf,
} from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp } from './create-test-app.js';
import { API, bearer, registerUser, type TestDevice } from './helpers/auth.js';
import { buildHabitBody, createHabit, createIdentity, daysAgo, today } from './helpers/designer.js';
import { checkIn } from './helpers/tracker.js';

const errorBody = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error;
const thisMonth = () => periodOf('monthly', today());
const lastMonth = () => periodOf('monthly', addDays(`${thisMonth()}-01`, -1));

describe('Monthly and annual reviews', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());
  const as = (device: TestDevice) => ({
    get: (path: string) => http().get(`${API}${path}`).set('Authorization', bearer(device)),
    put: (path: string) => http().put(`${API}${path}`).set('Authorization', bearer(device)),
    post: (path: string) => http().post(`${API}${path}`).set('Authorization', bearer(device)),
  });

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires an access token', async () => {
    await http().get(`${API}/periodic-reviews`).expect(401);
    await http().get(`${API}/periodic-reviews/monthly/${thisMonth()}`).expect(401);
    await http().put(`${API}/periodic-reviews/monthly/${thisMonth()}`).send({}).expect(401);
    await http().post(`${API}/periodic-reviews/monthly/${thisMonth()}/complete`).expect(401);
  });

  it('rejects a period that doesn’t match its kind, and one that hasn’t started', async () => {
    const device = await registerUser(app);
    await as(device).get('/periodic-reviews/monthly/2026').expect(400);
    await as(device).get('/periodic-reviews/annual/2026-11').expect(400);
    const res = await as(device).get('/periodic-reviews/annual/2999').expect(400);
    expect(errorBody(res).code).toBe('VALIDATION_FAILED');
  });

  it('shows live stats for a month with no saved review', async () => {
    const device = await registerUser(app);
    const identity = await createIdentity(app, device, { statement: 'I am a runner' });
    const habit = await createHabit(
      app,
      device,
      buildHabitBody({
        startDate: daysAgo(60),
        identityId: identity.id,
        schedule: { type: 'daily' },
        measure: { type: 'check' },
      }),
    );
    for (let ago = 5; ago >= 1; ago -= 1) await checkIn(app, device, habit.id, daysAgo(ago));

    const res = await as(device)
      .get('/periodic-reviews/annual/' + today().slice(0, 4))
      .expect(200);
    const review = PeriodicReviewSchema.parse(res.body);
    expect(review).toMatchObject({ kind: 'annual', status: 'draft', inProgress: true });
    expect(review.stats.insights.overall.completed).toBeGreaterThanOrEqual(5);
    expect(review.stats.identities).toEqual([
      expect.objectContaining({ identityId: identity.id, statement: 'I am a runner' }),
    ]);
    expect(review.reflection.focus).toBe('');
    expect(review.updatedAt).toBeNull();
  });

  it('saves a draft (idempotent), then completes it and freezes it', async () => {
    const device = await registerUser(app);
    const identity = await createIdentity(app, device, { statement: 'I am a reader' });
    const path = `/periodic-reviews/monthly/${thisMonth()}`;
    const reflection = {
      wins: ' read daily ',
      focus: 'Finish the book',
      integrity: [{ identityId: identity.id, answer: 'yes' }],
    };

    const first = await as(device).put(path).send({ reflection }).expect(200);
    const second = await as(device).put(path).send({ reflection }).expect(200);
    expect(PeriodicReviewSchema.parse(first.body).reflection).toMatchObject({ wins: 'read daily' });
    expect(PeriodicReviewSchema.parse(second.body).status).toBe('draft');

    const done = await as(device).post(`${path}/complete`).send({}).expect(200);
    const completed = PeriodicReviewSchema.parse(done.body);
    expect(completed).toMatchObject({
      status: 'completed',
      reflection: { focus: 'Finish the book' },
    });
    expect(completed.completedAt).not.toBeNull();

    // Immutable now: no more drafts, no second completion.
    expect(errorBody(await as(device).put(path).send({ reflection }).expect(409)).code).toBe(
      'CONFLICT',
    );
    await as(device).post(`${path}/complete`).send({}).expect(409);

    // The frozen stats survive a habit created later.
    await createHabit(app, device, buildHabitBody({ startDate: daysAgo(3) }));
    const again = PeriodicReviewSchema.parse((await as(device).get(path).expect(200)).body);
    expect(again.stats).toEqual(completed.stats);
  });

  it('needs a focus to complete, and only the user’s own identities in the answers', async () => {
    const device = await registerUser(app);
    const path = `/periodic-reviews/monthly/${lastMonth()}`;
    const res = await as(device)
      .post(`${path}/complete`)
      .send({ reflection: { wins: 'x' } })
      .expect(400);
    expect(errorBody(res).code).toBe('VALIDATION_FAILED');

    const stranger = await registerUser(app);
    const theirs = await createIdentity(app, stranger, { statement: 'I am a swimmer' });
    await as(device)
      .put(path)
      .send({ reflection: { integrity: [{ identityId: theirs.id, answer: 'no' }] } })
      .expect(400);
    await as(device)
      .put(path)
      .send({ reflection: { integrity: [{ identityId: randomUUID(), answer: 'no' }] } })
      .expect(400);
  });

  it('lists the saved reviews whole: the reflection, and the frozen stats once completed', async () => {
    const device = await registerUser(app);
    const habit = await createHabit(app, device, buildHabitBody({ startDate: daysAgo(10) }));
    await checkIn(app, device, habit.id, daysAgo(2));
    await as(device)
      .put(`/periodic-reviews/annual/${today().slice(0, 4)}`)
      .send({ reflection: { wins: 'Started' } })
      .expect(200);
    const completed = PeriodicReviewSchema.parse(
      (
        await as(device)
          .post(`/periodic-reviews/monthly/${thisMonth()}/complete`)
          .send({ reflection: { focus: 'More' } })
          .expect(200)
      ).body,
    );

    const list = PeriodicReviewListSchema.parse(
      (await as(device).get('/periodic-reviews').expect(200)).body,
    );
    expect(list.items.map((item) => [item.kind, item.status])).toEqual(
      expect.arrayContaining([
        ['annual', 'draft'],
        ['monthly', 'completed'],
      ]),
    );
    const draft = list.items.find((item) => item.kind === 'annual');
    expect(draft).toMatchObject({ rate: null, stats: null, reflection: { wins: 'Started' } });
    expect(draft?.updatedAt).toEqual(expect.any(String));
    // The same as the review's own GET, so the web app can show it from the list (offline too).
    const monthly = list.items.find((item) => item.kind === 'monthly');
    expect(monthly).toMatchObject({
      reflection: { focus: 'More' },
      stats: completed.stats,
      rate: completed.stats.insights.overall.rate,
      completedAt: completed.completedAt,
    });
  });

  describe('user isolation', () => {
    it('never shows or touches another user’s review', async () => {
      const alice = await registerUser(app);
      const bob = await registerUser(app);
      const path = `/periodic-reviews/monthly/${thisMonth()}`;
      await as(alice)
        .put(path)
        .send({ reflection: { wins: 'alice only', focus: 'A' } })
        .expect(200);

      // Bob sees his own empty draft, not Alice's.
      const bobs = PeriodicReviewSchema.parse((await as(bob).get(path).expect(200)).body);
      expect(bobs.reflection.wins).toBe('');
      expect(bobs.updatedAt).toBeNull();
      expect((await as(bob).get('/periodic-reviews').expect(200)).body.items).toEqual([]);

      // Bob completing his doesn't complete Alice's.
      await as(bob)
        .post(`${path}/complete`)
        .send({ reflection: { focus: 'B' } })
        .expect(200);
      const alices = PeriodicReviewSchema.parse((await as(alice).get(path).expect(200)).body);
      expect(alices).toMatchObject({ status: 'draft', reflection: { wins: 'alice only' } });
    });
  });
});
