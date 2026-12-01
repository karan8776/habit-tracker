import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  addDays,
  ApiErrorBodySchema,
  ENVIRONMENT_MAX_CUES_PER_SPACE,
  ENVIRONMENT_MAX_SPACES,
  EnvironmentCueSchema,
  EnvironmentResponseSchema,
  EnvironmentSpaceSchema,
  toLocalDate,
} from '@habit/shared';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp } from './create-test-app.js';
import { API, bearer, registerUser, type TestDevice } from './helpers/auth.js';
import { expectUserIsolation } from './helpers/user-isolation.js';

const errorBody = (res: request.Response) => ApiErrorBodySchema.parse(res.body).error;

describe('Environment audit', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let alice: TestDevice;
  let bob: TestDevice;
  const http = () => request(app.getHttpServer());
  const as = (device: TestDevice) => ({
    get: (path: string) => http().get(`${API}${path}`).set('Authorization', bearer(device)),
    put: (path: string) => http().put(`${API}${path}`).set('Authorization', bearer(device)),
    patch: (path: string) => http().patch(`${API}${path}`).set('Authorization', bearer(device)),
    delete: (path: string) => http().delete(`${API}${path}`).set('Authorization', bearer(device)),
  });
  const addSpace = async (
    device: TestDevice,
    body: object = { name: 'Bedroom', kind: 'place' },
  ) => {
    const id = randomUUID();
    await as(device).put(`/environment/spaces/${id}`).send(body).expect(201);
    return id;
  };
  const addCue = async (device: TestDevice, spaceId: string, body: object = {}) => {
    const id = randomUUID();
    await as(device)
      .put(`/environment/cues/${id}`)
      .send({ spaceId, text: 'Charger next to the bed → scrolling', effect: 'hurts', ...body })
      .expect(201);
    return id;
  };
  const audit = async (device: TestDevice) =>
    EnvironmentResponseSchema.strict().parse(
      (await as(device).get('/environment').expect(200)).body,
    ).spaces;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
    alice = await registerUser(app);
    bob = await registerUser(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires an access token', async () => {
    await http().get(`${API}/environment`).expect(401);
  });

  describe('spaces', () => {
    it('adds a space with the client’s id, at the end', async () => {
      const carol = await registerUser(app);
      const first = await addSpace(carol, { name: '  Desk ', kind: 'place' });
      const second = await addSpace(carol, { name: 'Phone home screen', kind: 'screen' });
      const spaces = await audit(carol);
      expect(spaces.map((s) => s.id)).toEqual([first, second]);
      expect(spaces[0]).toMatchObject({ name: 'Desk', kind: 'place', sortOrder: 0, cues: [] });
      expect(spaces[1]?.sortOrder).toBe(1);
    });

    it('is idempotent: repeating it returns the existing space (200) unchanged', async () => {
      const id = await addSpace(alice);
      const res = await as(alice)
        .put(`/environment/spaces/${id}`)
        .send({ name: 'Something else', kind: 'screen' })
        .expect(200);
      expect(EnvironmentSpaceSchema.strict().parse(res.body)).toMatchObject({
        id,
        name: 'Bedroom',
        kind: 'place',
      });
    });

    it('refuses an invalid body', async () => {
      const res = await as(alice)
        .put(`/environment/spaces/${randomUUID()}`)
        .send({ name: '', kind: 'room' })
        .expect(400);
      expect(errorBody(res).code).toBe('VALIDATION_FAILED');
    });

    it('holds a limited number of spaces', async () => {
      const dave = await registerUser(app);
      for (let i = 0; i < ENVIRONMENT_MAX_SPACES; i++) {
        await addSpace(dave, { name: `Space ${i}`, kind: 'place' });
      }
      const res = await as(dave)
        .put(`/environment/spaces/${randomUUID()}`)
        .send({ name: 'One too many', kind: 'place' })
        .expect(400);
      expect(errorBody(res).code).toBe('VALIDATION_FAILED');
    });

    it('renames a space and changes its kind', async () => {
      const id = await addSpace(alice);
      const res = await as(alice)
        .patch(`/environment/spaces/${id}`)
        .send({ name: 'Home office', kind: 'place' })
        .expect(200);
      expect(res.body).toMatchObject({ name: 'Home office', kind: 'place' });
      await as(alice).patch(`/environment/spaces/${id}`).send({}).expect(400);
    });

    it('deletes a space together with its cues, and a repeat is a 404', async () => {
      const id = await addSpace(alice);
      const cue = await addCue(alice, id);
      await as(alice).delete(`/environment/spaces/${id}`).expect(204);
      expect(await prisma.environmentCue.count({ where: { id: cue } })).toBe(0);
      const res = await as(alice).delete(`/environment/spaces/${id}`).expect(404);
      expect(errorBody(res).code).toBe('NOT_FOUND');
    });

    it('reorders: the listed spaces swap the positions they hold', async () => {
      const erin = await registerUser(app);
      const a = await addSpace(erin, { name: 'A', kind: 'place' });
      const b = await addSpace(erin, { name: 'B', kind: 'place' });
      const c = await addSpace(erin, { name: 'C', kind: 'place' });
      const res = await as(erin)
        .put('/environment/spaces/order')
        .send({ ids: [c, a, b] })
        .expect(200);
      expect(EnvironmentResponseSchema.parse(res.body).spaces.map((s) => s.id)).toEqual([c, a, b]);
      expect((await audit(erin)).map((s) => s.id)).toEqual([c, a, b]);
    });

    it('refuses to reorder another user’s space', async () => {
      const mine = await addSpace(alice);
      const theirs = await addSpace(bob);
      await as(alice)
        .put('/environment/spaces/order')
        .send({ ids: [mine, theirs] })
        .expect(404);
    });
  });

  describe('cues', () => {
    it('adds a cue to a space; the audit lists it in the space, in the order added', async () => {
      const space = await addSpace(alice);
      const one = await addCue(alice, space, { text: 'First', effect: 'helps' });
      const two = await addCue(alice, space, { text: 'Second', change: '  Hide it ' });
      const found = (await audit(alice)).find((s) => s.id === space);
      expect(found?.cues.map((c) => c.id)).toEqual([one, two]);
      expect(found?.cues[1]).toMatchObject({ change: 'Hide it', changeDoneOn: null });
      EnvironmentCueSchema.strict().parse(found?.cues[0]);
    });

    it('is idempotent', async () => {
      const space = await addSpace(alice);
      const id = await addCue(alice, space);
      const res = await as(alice)
        .put(`/environment/cues/${id}`)
        .send({ spaceId: space, text: 'Different', effect: 'helps' })
        .expect(200);
      expect(res.body).toMatchObject({ text: 'Charger next to the bed → scrolling' });
    });

    it('refuses an invalid body', async () => {
      const space = await addSpace(alice);
      const res = await as(alice)
        .put(`/environment/cues/${randomUUID()}`)
        .send({ spaceId: space, text: 'x'.repeat(121), effect: 'neutral' })
        .expect(400);
      expect(errorBody(res).code).toBe('VALIDATION_FAILED');
    });

    it('holds a limited number of cues per space', async () => {
      const space = await addSpace(alice);
      for (let i = 0; i < ENVIRONMENT_MAX_CUES_PER_SPACE; i++) {
        await addCue(alice, space, { text: `Cue ${i}` });
      }
      const res = await as(alice)
        .put(`/environment/cues/${randomUUID()}`)
        .send({ spaceId: space, text: 'One too many', effect: 'hurts' })
        .expect(400);
      expect(errorBody(res).code).toBe('VALIDATION_FAILED');
      // Another space is unaffected.
      await addCue(alice, await addSpace(alice));
    });

    it('is a 404 to add a cue to another user’s space (and nothing is created)', async () => {
      const theirs = await addSpace(bob);
      const id = randomUUID();
      await as(alice)
        .put(`/environment/cues/${id}`)
        .send({ spaceId: theirs, text: 'Sneaky', effect: 'hurts' })
        .expect(404);
      expect(await prisma.environmentCue.count({ where: { id } })).toBe(0);
    });

    it('ticks a change done, unticks it, and clears the date when the change is removed', async () => {
      const space = await addSpace(alice);
      const id = await addCue(alice, space, { change: 'Charge it in the kitchen' });
      const today = toLocalDate(new Date(), 'UTC');

      let res = await as(alice)
        .patch(`/environment/cues/${id}`)
        .send({ changeDoneOn: today })
        .expect(200);
      expect(res.body).toMatchObject({ changeDoneOn: today });

      res = await as(alice)
        .patch(`/environment/cues/${id}`)
        .send({ changeDoneOn: null })
        .expect(200);
      expect(res.body.changeDoneOn).toBeNull();

      await as(alice).patch(`/environment/cues/${id}`).send({ changeDoneOn: today }).expect(200);
      res = await as(alice).patch(`/environment/cues/${id}`).send({ change: null }).expect(200);
      expect(res.body).toMatchObject({ change: null, changeDoneOn: null });
    });

    it('can’t tick a done date on a cue with no change', async () => {
      const space = await addSpace(alice);
      const id = await addCue(alice, space);
      const res = await as(alice)
        .patch(`/environment/cues/${id}`)
        .send({ changeDoneOn: toLocalDate(new Date(), 'UTC') })
        .expect(200);
      expect(res.body.changeDoneOn).toBeNull();
    });

    it('refuses a done date in the future', async () => {
      const space = await addSpace(alice);
      const id = await addCue(alice, space, { change: 'Move it' });
      const res = await as(alice)
        .patch(`/environment/cues/${id}`)
        .send({ changeDoneOn: addDays(toLocalDate(new Date(), 'UTC'), 5) })
        .expect(400);
      expect(errorBody(res).code).toBe('VALIDATION_FAILED');
    });

    it('edits the text and the effect, and refuses an empty change', async () => {
      const space = await addSpace(alice);
      const id = await addCue(alice, space);
      const res = await as(alice)
        .patch(`/environment/cues/${id}`)
        .send({ text: ' Book on the pillow ', effect: 'helps' })
        .expect(200);
      expect(res.body).toMatchObject({ text: 'Book on the pillow', effect: 'helps' });
      await as(alice).patch(`/environment/cues/${id}`).send({}).expect(400);
    });

    it('removes a cue, and a repeat is a 404', async () => {
      const space = await addSpace(alice);
      const id = await addCue(alice, space);
      await as(alice).delete(`/environment/cues/${id}`).expect(204);
      const res = await as(alice).delete(`/environment/cues/${id}`).expect(404);
      expect(errorBody(res).code).toBe('NOT_FOUND');
    });
  });

  describe('GET /environment', () => {
    it('lists only the caller’s spaces', async () => {
      const frank = await registerUser(app);
      const mine = await addSpace(frank);
      await addSpace(alice);
      expect((await audit(frank)).map((s) => s.id)).toEqual([mine]);
    });
  });

  describe('user isolation', () => {
    it('keeps spaces apart (404 for another user’s space)', async () => {
      const id = await addSpace(alice);
      await expectUserIsolation(app, {
        intruder: bob,
        requests: [
          (h) => h.patch(`${API}/environment/spaces/${id}`).send({ name: 'Mine now' }),
          (h) => h.delete(`${API}/environment/spaces/${id}`),
          // A PUT with another user's id is a 404, never a leak or an overwrite.
          (h) => h.put(`${API}/environment/spaces/${id}`).send({ name: 'Mine', kind: 'place' }),
        ],
        ownerStillSees: async () => {
          const space = (await audit(alice)).find((s) => s.id === id);
          expect(space?.name).toBe('Bedroom');
          expect((await audit(bob)).find((s) => s.id === id)).toBeUndefined();
        },
      });
    });

    it('keeps cues apart (404 for another user’s cue)', async () => {
      const space = await addSpace(alice);
      const id = await addCue(alice, space, { change: 'Move it' });
      const bobSpace = await addSpace(bob);
      await expectUserIsolation(app, {
        intruder: bob,
        requests: [
          (h) => h.patch(`${API}/environment/cues/${id}`).send({ text: 'Mine now' }),
          (h) => h.delete(`${API}/environment/cues/${id}`),
          (h) =>
            h
              .put(`${API}/environment/cues/${id}`)
              .send({ spaceId: bobSpace, text: 'Mine', effect: 'helps' }),
        ],
        ownerStillSees: async () => {
          const cue = (await audit(alice)).flatMap((s) => s.cues).find((c) => c.id === id);
          expect(cue?.text).toBe('Charger next to the bed → scrolling');
          expect((await audit(bob)).flatMap((s) => s.cues)).toHaveLength(0);
        },
      });
    });
  });

  it('deleting the account removes its spaces and cues', async () => {
    const gone = await registerUser(app);
    const space = await addSpace(gone);
    await addCue(gone, space);
    await http()
      .delete(`${API}/me`)
      .set('Authorization', bearer(gone))
      .send({ password: gone.password })
      .expect(204);
    expect(await prisma.environmentSpace.count({ where: { userId: gone.userId } })).toBe(0);
    expect(await prisma.environmentCue.count({ where: { userId: gone.userId } })).toBe(0);
  });
});
