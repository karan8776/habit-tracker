import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiErrorBodySchema } from '@habit/shared';
import request, { type Agent, type Test } from 'supertest';
import { expect } from 'vitest';
import { bearer, type TestDevice } from './auth.js';

/** Builds one request against another user's record, e.g. `(http) => http.delete('/api/v1/…/id')`. */
export type IsolationRequest = (http: Agent) => Test;

/**
 * Asserts that `intruder` can't read or change records that belong to someone else
 * (docs/06-api-and-sync.md §1): every request must answer **404 NOT_FOUND**, never 200 or 403,
 * so the API doesn't even reveal that the record exists.
 *
 * Pass `ownerStillSees` to prove, as the owner, that nothing was changed by the attempts.
 * Every endpoint that takes a record id gets one of these tests.
 *
 * @example
 *   await expectUserIsolation(app, {
 *     intruder: bob,
 *     requests: [(http) => http.delete(`/api/v1/auth/sessions/${alice.sessionId}`)],
 *     ownerStillSees: async () => { … alice's session still works … },
 *   });
 */
export async function expectUserIsolation(
  app: NestExpressApplication,
  {
    intruder,
    requests,
    ownerStillSees,
  }: {
    intruder: TestDevice;
    requests: IsolationRequest[];
    ownerStillSees?: () => Promise<void>;
  },
): Promise<void> {
  expect(requests.length, 'give at least one request to check').toBeGreaterThan(0);

  for (const build of requests) {
    const pending = build(request(app.getHttpServer())).set('Authorization', bearer(intruder));
    const label = `${pending.method} ${new URL(pending.url).pathname}`;
    const res = await pending;
    expect(res.status, `${label} should answer 404 to another user`).toBe(404);
    expect(ApiErrorBodySchema.parse(res.body).error.code, label).toBe('NOT_FOUND');
  }

  await ownerStillSees?.();
}
