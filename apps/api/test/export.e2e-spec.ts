import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  ApiErrorBodySchema,
  type ExportFile,
  ExportFileSchema,
  ImportResultSchema,
} from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-test-app.js';
import { API, bearer, registerUser, type TestDevice } from './helpers/auth.js';
import {
  breakHabitBody,
  buildHabitBody,
  createHabit,
  createIdentity,
  daysAgo,
  today,
} from './helpers/designer.js';
import { createPlan, logSlip } from './helpers/slip-ups.js';
import { checkIn, listEntries } from './helpers/tracker.js';

const errorBody = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error;
/** What must survive a round trip: everything but when and from where it was exported. */
const data = ({ exportedAt: _at, account: _account, ...rest }: ExportFile) => rest;

describe('Export / import', () => {
  let app: NestExpressApplication;
  const http = () => request(app.getHttpServer());
  const as = (device: TestDevice) => ({
    get: (path: string) => http().get(`${API}${path}`).set('Authorization', bearer(device)),
    post: (path: string) => http().post(`${API}${path}`).set('Authorization', bearer(device)),
    patch: (path: string) => http().patch(`${API}${path}`).set('Authorization', bearer(device)),
    delete: (path: string) => http().delete(`${API}${path}`).set('Authorization', bearer(device)),
  });

  const exportOf = async (device: TestDevice) =>
    ExportFileSchema.parse((await as(device).get('/export').expect(200)).body);
  const importInto = async (device: TestDevice, file: object, mode: 'merge' | 'replace') =>
    ImportResultSchema.parse(
      (await as(device).post(`/import?mode=${mode}`).send(file).expect(200)).body,
    );

  /**
   * An account with a bit of everything: preferences, identity, habits (stacked, paused),
   * check-ins, if-then plans (one deleted after a slip used it) and a slip-up that created a plan.
   */
  async function seededUser(): Promise<TestDevice> {
    const device = await registerUser(app);
    await as(device).patch('/me/settings').send({ theme: 'dark', weekStartsOn: 0 }).expect(200);
    const identity = await createIdentity(app, device, {
      statement: 'I am a runner',
      why: 'Health',
    });
    const run = await createHabit(
      app,
      device,
      buildHabitBody({
        identityId: identity.id,
        schedule: { type: 'daily' },
        measure: { type: 'count', target: 2, unit: 'km' },
        startDate: daysAgo(10),
      }),
    );
    const body = buildHabitBody({ name: 'Stretch', startDate: daysAgo(10) });
    const stretch = await createHabit(app, device, {
      ...body,
      design: {
        ...body.design,
        obvious: { ...body.design.obvious, habitStack: { afterHabitId: run.id, anchor: 'Run' } },
      },
    });
    const phone = await createHabit(app, device, breakHabitBody({ startDate: daysAgo(10) }));
    await as(device).post(`/habits/${phone.id}/pause`).send({ today: today() }).expect(200);
    await checkIn(app, device, run.id, daysAgo(3), { status: 'done', value: 2.5, note: 'Rain' });
    await checkIn(app, device, run.id, daysAgo(2), { status: 'skipped', skipReason: 'Sick' });
    await checkIn(app, device, run.id, daysAgo(1), { status: 'done', value: 1 });
    await checkIn(app, device, stretch.id, daysAgo(1), { status: 'missed' });
    await checkIn(app, device, phone.id, daysAgo(4), { status: 'done' });
    await createPlan(app, device, stretch.id, { ifTrigger: 'I wake up late' });
    const oldPlan = await createPlan(app, device, stretch.id, { category: 'energy' });
    await logSlip(app, device, stretch.id, {
      date: daysAgo(1), // already missed: the entry stays as it is
      obstaclePlanId: oldPlan.id,
      planOutcome: 'used-failed',
      lawToStrengthen: 'easy',
      newPlan: {
        id: randomUUID(),
        category: 'energy',
        ifTrigger: 'I’m stiff after the run',
        thenResponse: 'stretch for one minute',
      },
    });
    await as(device).delete(`/plans/${oldPlan.id}`).expect(204);
    return device;
  }

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /export', () => {
    it('gives all of the user’s data as one file', async () => {
      const device = await seededUser();
      const res = await as(device).get('/export').expect(200);
      expect(res.headers['content-disposition']).toMatch(
        /^attachment; filename="habit-tracker-\d{4}-\d{2}-\d{2}\.json"$/,
      );
      const file = ExportFileSchema.parse(res.body);
      expect(file).toMatchObject({
        format: 'habit-tracker-export',
        version: 1,
        account: { email: device.email, name: null },
        settings: { theme: 'dark', weekStartsOn: 0 },
      });
      expect(file.identities).toHaveLength(1);
      expect(file.habits.map((habit) => habit.name)).toEqual([
        'Morning run',
        'Stretch',
        'No phone in bed',
      ]);
      expect(file.entries).toHaveLength(5);
      expect(file.obstaclePlans.map((plan) => [plan.ifTrigger, plan.deletedAt !== null])).toEqual([
        ['I wake up late', false],
        ['I’m running late in the morning', true], // deleted, kept for the slip that used it
        ['I’m stiff after the run', false],
      ]);
      expect(file.slipUps).toMatchObject([
        { obstaclePlanId: file.obstaclePlans[1]!.id, newPlanCreated: file.obstaclePlans[2]!.id },
      ]);
      expect(file.entries.map((entry) => entry.date)).toEqual(
        [...file.entries.map((e) => e.date)].sort(),
      );
    });
  });

  describe('POST /import', () => {
    it('export → wipe (delete the account) → import restores identical data', async () => {
      const device = await seededUser();
      const before = await exportOf(device);
      await as(device).delete('/me').send({ password: device.password }).expect(204);

      const fresh = await registerUser(app);
      const result = await importInto(fresh, before, 'replace');
      expect(result).toEqual({
        mode: 'replace',
        imported: { identities: 1, habits: 3, entries: 5, obstaclePlans: 3, slipUps: 1 },
        skipped: { identities: 0, habits: 0, entries: 0, obstaclePlans: 0, slipUps: 0 },
      });
      expect(data(await exportOf(fresh))).toEqual(data(before));
    });

    it('replace: restores the file exactly, whatever changed since', async () => {
      const device = await seededUser();
      const before = await exportOf(device);
      const [run] = before.habits;
      await checkIn(app, device, run!.id, today());
      await checkIn(app, device, run!.id, daysAgo(3), { status: 'missed' });
      await createHabit(app, device, breakHabitBody({ name: 'Added later' }));
      await as(device).patch('/me/settings').send({ theme: 'light' }).expect(200);

      await importInto(device, before, 'replace');
      expect(data(await exportOf(device))).toEqual(data(before));
    });

    it('merge (the default): adds what’s missing and keeps what the account has', async () => {
      const device = await seededUser();
      const before = await exportOf(device);
      const run = before.habits[0]!;
      await as(device)
        .delete(`/habits/${run.id}/entries/${daysAgo(3)}`)
        .expect(204);
      await checkIn(app, device, run.id, daysAgo(1), { status: 'minimum' });
      await checkIn(app, device, run.id, today());
      await as(device).patch('/me/settings').send({ theme: 'light' }).expect(200);

      const res = await as(device).post('/import').send(before).expect(200);
      expect(ImportResultSchema.parse(res.body)).toEqual({
        mode: 'merge',
        imported: { identities: 0, habits: 0, entries: 1, obstaclePlans: 0, slipUps: 0 },
        skipped: { identities: 1, habits: 3, entries: 4, obstaclePlans: 3, slipUps: 1 },
      });
      const entries = await listEntries(app, device, `?habitId=${run.id}&from=${daysAgo(10)}`);
      expect(entries.map((entry) => [entry.date, entry.status])).toEqual([
        [daysAgo(3), 'done'], // restored
        [daysAgo(2), 'skipped'],
        [daysAgo(1), 'minimum'], // the account's own version is kept
        [today(), 'done'],
      ]);
      expect((await exportOf(device)).settings?.theme).toBe('light');
    });

    it('into another account: records get new ids, references follow, the owner is untouched', async () => {
      const alice = await seededUser();
      const alicesFile = await exportOf(alice);
      const bob = await registerUser(app);
      expect((await exportOf(bob)).habits).toEqual([]);

      await importInto(bob, alicesFile, 'replace');
      expect(data(await exportOf(alice))).toEqual(data(alicesFile));

      const bobs = await exportOf(bob);
      const records = (file: ExportFile) => [
        ...file.identities,
        ...file.habits,
        ...file.entries,
        ...file.obstaclePlans,
        ...file.slipUps,
      ];
      const aliceIds = new Set(records(alicesFile).map((r) => r.id));
      expect(records(bobs).some((r) => aliceIds.has(r.id))).toBe(false);
      const [bobsSlip] = bobs.slipUps;
      expect(bobsSlip).toMatchObject({
        habitId: bobs.habits[1]!.id,
        obstaclePlanId: bobs.obstaclePlans[1]!.id,
        newPlanCreated: bobs.obstaclePlans[2]!.id,
      });
      expect(new Set(bobs.obstaclePlans.map((p) => p.habitId))).toEqual(
        new Set([bobs.habits[1]!.id]),
      );
      const [run, stretch] = bobs.habits;
      expect(run!.identityId).toBe(bobs.identities[0]!.id);
      expect(stretch!.design.obvious.habitStack?.afterHabitId).toBe(run!.id);
      expect(new Set(bobs.entries.map((e) => e.habitId))).toEqual(
        new Set(bobs.habits.map((h) => h.id)),
      );
      // Same content otherwise. (Entries are compared by habit name: the new ids order differently.)
      expect(bobs.habits.map((h) => h.name)).toEqual(alicesFile.habits.map((h) => h.name));
      const content = (file: ExportFile) =>
        file.entries
          .map((e) => [
            file.habits.find((h) => h.id === e.habitId)!.name,
            e.date,
            e.status,
            e.value,
            e.note,
          ])
          .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
      expect(content(bobs)).toEqual(content(alicesFile));
    });

    it('a stacked-after habit missing from the file is unlinked; the anchor text stays', async () => {
      const device = await seededUser();
      const file = await exportOf(device);
      const fresh = await registerUser(app);
      await importInto(
        fresh,
        { ...file, habits: file.habits.slice(1), entries: [], obstaclePlans: [], slipUps: [] },
        'replace',
      );
      const [stretch] = (await exportOf(fresh)).habits;
      expect(stretch!.design.obvious.habitStack).toEqual({ anchor: 'Run' });
    });

    it('rejects an invalid file with every issue, and writes nothing', async () => {
      const device = await seededUser();
      const file = await exportOf(device);
      const broken = {
        ...file,
        entries: [
          ...file.entries,
          { ...file.entries[0]!, id: randomUUID(), habitId: randomUUID() },
          { ...file.entries[0]!, id: randomUUID(), date: '2099-01-01' },
        ],
      };
      const res = await as(device).post('/import?mode=replace').send(broken).expect(400);
      expect(errorBody(res).code).toBe('VALIDATION_FAILED');
      expect(errorBody(res).details?.map((d) => d.path)).toEqual([
        'entries.5.habitId',
        'entries.6.date',
      ]);
      expect(data(await exportOf(device))).toEqual(data(file));

      const notAnExport = await as(device).post('/import').send({ hello: 'world' }).expect(400);
      expect(errorBody(notAnExport).details?.[0]?.path).toBe('format');
      await as(device).post('/import?mode=overwrite').send(file).expect(400);
    });

    it('is one transaction: a failure part-way leaves the account as it was', async () => {
      const device = await seededUser();
      const before = await exportOf(device);
      const prisma = app.get(PrismaService);
      const transaction = prisma.$transaction.bind(prisma) as (...args: unknown[]) => unknown;
      // The last write of the import (the check-ins) fails, after the deletes and other inserts.
      vi.spyOn(prisma, '$transaction').mockImplementationOnce(((
        run: (tx: unknown) => unknown,
        options: unknown,
      ) =>
        transaction(
          (tx: Record<string, unknown>) =>
            run(
              new Proxy(tx, {
                get: (target, key) =>
                  key === 'habitEntry'
                    ? new Proxy(target[key] as object, {
                        get: (delegate, method) =>
                          method === 'createMany'
                            ? () => Promise.reject(new Error('disk full'))
                            : (delegate as Record<PropertyKey, unknown>)[method],
                      })
                    : target[key as string],
              }),
            ),
          options,
        )) as never);

      const res = await as(device).post('/import?mode=replace').send(before).expect(500);
      expect(errorBody(res).code).toBe('INTERNAL');
      expect(data(await exportOf(device))).toEqual(data(before));
    });

    it('a file over the size limit is 413 PAYLOAD_TOO_LARGE; other routes keep the 100 kB limit', async () => {
      const device = await registerUser(app);
      const res = await as(device)
        .post('/import')
        .set('Content-Type', 'application/json')
        .send(JSON.stringify({ padding: 'x'.repeat(11 * 1024 * 1024) }))
        .expect(413);
      expect(errorBody(res).code).toBe('PAYLOAD_TOO_LARGE');
      // 200 kB is fine for an import (it fails validation, not the size check)…
      await as(device)
        .post('/import')
        .send({ padding: 'x'.repeat(200 * 1024) })
        .expect(400);
      // …but too big anywhere else.
      await as(device)
        .patch('/me/settings')
        .send({ theme: 'dark', padding: 'x'.repeat(200 * 1024) })
        .expect(413);
    });
  });
});
