import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  ApiErrorBodySchema,
  applySyncPull,
  SYNC_TOMBSTONE_RETENTION_DAYS,
  SyncPullResponseSchema,
} from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-test-app.js';
import { API, bearer, registerUser, type TestDevice } from './helpers/auth.js';
import { buildHabitBody, createHabit, createIdentity, daysAgo } from './helpers/designer.js';
import { createPlan } from './helpers/slip-ups.js';
import { checkIn } from './helpers/tracker.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Sync', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  const http = () => request(app.getHttpServer());
  const as = (device: TestDevice) => ({
    get: (path: string) => http().get(`${API}${path}`).set('Authorization', bearer(device)),
    put: (path: string) => http().put(`${API}${path}`).set('Authorization', bearer(device)),
    delete: (path: string) => http().delete(`${API}${path}`).set('Authorization', bearer(device)),
  });
  const pull = async (device: TestDevice, cursor?: string) =>
    SyncPullResponseSchema.strict().parse(
      (
        await as(device)
          .get(`/sync/pull${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`)
          .expect(200)
      ).body,
    );
  const addSpace = async (device: TestDevice) => {
    const id = randomUUID();
    await as(device)
      .put(`/environment/spaces/${id}`)
      .send({ name: 'Bedroom', kind: 'place' })
      .expect(201);
    return id;
  };
  const addCue = async (device: TestDevice, spaceId: string) => {
    const id = randomUUID();
    await as(device)
      .put(`/environment/cues/${id}`)
      .send({ spaceId, text: 'Charger next to the bed', effect: 'hurts' })
      .expect(201);
    return id;
  };
  /** Makes everything the user has look old, so a delta pull only has what changes next. */
  const ageEverything = async (userId: string) => {
    const old = new Date(Date.now() - 10 * DAY_MS);
    for (const table of [
      prisma.identity,
      prisma.habit,
      prisma.habitEntry,
      prisma.obstaclePlan,
      prisma.environmentSpace,
      prisma.environmentCue,
      prisma.settings,
    ] as unknown as { updateMany(args: object): Promise<unknown> }[]) {
      await table.updateMany({ where: { userId }, data: { updatedAt: old } });
    }
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires an access token', async () => {
    await http().get(`${API}/sync/pull`).expect(401);
  });

  it('rejects a cursor that isn’t a timestamp', async () => {
    const alice = await registerUser(app);
    const res = await as(alice).get('/sync/pull?cursor=yesterday').expect(400);
    expect(ApiErrorBodySchema.parse(res.body).error.code).toBe('VALIDATION_FAILED');
  });

  it('without a cursor, sends everything, in the list endpoints’ shapes', async () => {
    const alice = await registerUser(app);
    const identity = await createIdentity(app, alice);
    const habit = await createHabit(app, alice, buildHabitBody({ startDate: daysAgo(10) }));
    const entry = await checkIn(app, alice, habit.id, daysAgo(0));
    const plan = await createPlan(app, alice, habit.id);
    const deletedPlan = await createPlan(app, alice, habit.id);
    await as(alice).delete(`/plans/${deletedPlan.id}`).expect(204);
    const spaceId = await addSpace(alice);
    const cueId = await addCue(alice, spaceId);

    const result = await pull(alice);
    expect(result.full).toBe(true);
    expect(result.settings).not.toBeNull();
    expect(result.identities.changed).toEqual([identity]);
    expect(result.habits.changed.map((h) => h.id)).toEqual([habit.id]);
    expect(result.entries.changed).toEqual([entry]);
    // Only live plans in a full pull.
    expect(result.plans.changed.map((p) => p.id)).toEqual([plan.id]);
    expect(result.plans.deleted).toEqual([]);
    expect(result.spaces.changed).toEqual([expect.objectContaining({ id: spaceId })]);
    expect(result.spaces.changed[0]).not.toHaveProperty('cues');
    expect(result.cues.changed).toEqual([expect.objectContaining({ id: cueId, spaceId })]);
    // The next cursor is a little before now, so a change made during the pull isn't missed.
    expect(Date.parse(result.cursor)).toBeLessThan(Date.now());
  });

  it('with a cursor, sends only what changed, and what was deleted (cascades too)', async () => {
    const alice = await registerUser(app);
    const habit = await createHabit(app, alice, buildHabitBody({ startDate: daysAgo(10) }));
    const kept = await checkIn(app, alice, habit.id, daysAgo(2));
    const removed = await checkIn(app, alice, habit.id, daysAgo(1));
    const plan = await createPlan(app, alice, habit.id);
    const spaceId = await addSpace(alice);
    const cueId = await addCue(alice, spaceId);
    const first = await pull(alice);
    await ageEverything(alice.userId);
    const cursor = new Date(Date.now() - 5 * DAY_MS).toISOString();

    // Nothing changed since the cursor: an empty delta.
    const quiet = await pull(alice, cursor);
    expect(quiet.full).toBe(false);
    expect(quiet.settings).toBeNull();
    expect(quiet.entries).toEqual({ changed: [], deleted: [] });
    expect(quiet.habits.changed).toEqual([]);

    // Another device: a new check-in, one removed, a plan deleted, a space (and its cue) deleted.
    const added = await checkIn(app, alice, habit.id, daysAgo(0));
    await as(alice).delete(`/habits/${habit.id}/entries/${removed.date}`).expect(204);
    await as(alice).delete(`/plans/${plan.id}`).expect(204);
    await as(alice).delete(`/environment/spaces/${spaceId}`).expect(204);

    const delta = await pull(alice, cursor);
    expect(delta.full).toBe(false);
    expect(delta.entries.changed).toEqual([added]);
    expect(delta.entries.deleted).toEqual([`${habit.id}:${removed.date}`]);
    expect(delta.plans).toEqual({ changed: [], deleted: [plan.id] });
    expect(delta.spaces.deleted).toEqual([spaceId]);
    expect(delta.cues.deleted).toEqual([cueId]);

    // Applied to what the device had, it gives the server's state.
    const device = applySyncPull(applySyncPull(null, first), delta);
    expect(device.entries.map((e) => e.date).sort()).toEqual([kept.date, added.date].sort());
    expect(device.plans).toEqual([]);
    expect(device.spaces).toEqual([]);
    expect(device.cues).toEqual([]);
  });

  it('a record created again is live: its deletion is no longer sent', async () => {
    const alice = await registerUser(app);
    const habit = await createHabit(app, alice, buildHabitBody({ startDate: daysAgo(10) }));
    const date = daysAgo(1);
    await checkIn(app, alice, habit.id, date);
    const cursor = new Date(Date.now() - DAY_MS).toISOString();
    await as(alice).delete(`/habits/${habit.id}/entries/${date}`).expect(204);
    expect((await pull(alice, cursor)).entries.deleted).toEqual([`${habit.id}:${date}`]);

    const again = await checkIn(app, alice, habit.id, date, { status: 'missed' });
    const delta = await pull(alice, cursor);
    expect(delta.entries).toEqual({ changed: [again], deleted: [] });
  });

  it('a cursor older than the deletions are kept, or from the future, gets everything', async () => {
    const alice = await registerUser(app);
    await createHabit(app, alice);
    const tooOld = new Date(Date.now() - (SYNC_TOMBSTONE_RETENTION_DAYS + 1) * DAY_MS);
    expect((await pull(alice, tooOld.toISOString())).full).toBe(true);
    const future = new Date(Date.now() + DAY_MS);
    expect((await pull(alice, future.toISOString())).full).toBe(true);
  });

  it('forgets deletions older than the retention', async () => {
    const alice = await registerUser(app);
    await prisma.syncTombstone.create({
      data: {
        userId: alice.userId,
        collection: 'entries',
        key: 'old',
        deletedAt: new Date(Date.now() - (SYNC_TOMBSTONE_RETENTION_DAYS + 1) * DAY_MS),
      },
    });
    await pull(alice);
    expect(await prisma.syncTombstone.count({ where: { userId: alice.userId } })).toBe(0);
  });

  it('only ever sends the caller’s own data (user isolation)', async () => {
    const alice = await registerUser(app);
    const bob = await registerUser(app);
    const habit = await createHabit(app, alice, buildHabitBody({ startDate: daysAgo(10) }));
    await checkIn(app, alice, habit.id, daysAgo(0));
    const cursor = new Date(Date.now() - DAY_MS).toISOString();
    await as(alice)
      .delete(`/habits/${habit.id}/entries/${daysAgo(0)}`)
      .expect(204);

    for (const result of [await pull(bob), await pull(bob, cursor)]) {
      expect(result.habits.changed).toEqual([]);
      expect(result.entries).toEqual({ changed: [], deleted: [] });
    }
  });

  it('deleting an account with data still works (no deletions are recorded for it)', async () => {
    const alice = await registerUser(app);
    const habit = await createHabit(app, alice, buildHabitBody({ startDate: daysAgo(10) }));
    await checkIn(app, alice, habit.id, daysAgo(0));
    const spaceId = await addSpace(alice);
    await addCue(alice, spaceId);
    await as(alice).delete('/me').send({ password: alice.password }).expect(204);
    expect(await prisma.syncTombstone.count({ where: { userId: alice.userId } })).toBe(0);
  });
});
