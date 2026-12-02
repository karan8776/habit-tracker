import { EMPTY_PERIOD_REFLECTION, type SavedPeriodicReview } from '@habit/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { authResponse, mockApi } from '../../test/mock-api';
import { contractRoutes, testContract } from '../../test/mock-contract-api';
import { environmentRoutes, testCue, testSpace } from '../../test/mock-environment-api';
import { scorecardRoutes, testScorecardItem } from '../../test/mock-scorecard-api';
import { clearSession, startSession } from '../auth-session';
import { OutboxKind, outboxOperations } from './operations';

/*
 * The operations added for the Phase 7 modules (Scorecard, Contract, Environment audit, monthly
 * and annual review). The outbox re-applies every queued change on top of each refetch, which may
 * already hold it, so each optimistic update must be idempotent; and every send must be safe to
 * repeat.
 */

/** Applies an operation's optimistic update to `data`, as the outbox does. */
function apply<T>(kind: keyof typeof outboxOperations, data: T, variables: unknown): T {
  const operation = outboxOperations[kind] as unknown as {
    optimistic: { apply: (data: T, variables: unknown) => T };
  };
  return operation.optimistic.apply(data, variables);
}

/** Applying a change twice gives the same as applying it once. */
function expectIdempotent<T>(kind: keyof typeof outboxOperations, data: T, variables: unknown) {
  const once = apply(kind, data, variables);
  expect(apply(kind, once, variables)).toEqual(once);
  return once;
}

const NOW = '2026-12-02T09:00:00.000Z';
const ID = '6f0e2a7c-3b1d-4e5f-8a9b-0c1d2e3f4a5b';

describe('optimistic updates are idempotent', () => {
  it('scorecard: add, change and remove', () => {
    const items = [testScorecardItem()];
    const added = expectIdempotent(OutboxKind.CreateScorecardItem, items, {
      id: ID,
      input: { behavior: 'Make coffee', timeOfDay: '07:00', rating: 'positive' },
      createdAt: NOW,
    });
    expect(added).toHaveLength(2);
    const changed = expectIdempotent(OutboxKind.UpdateScorecardItem, added, {
      id: ID,
      patch: { rating: 'neutral' },
      name: 'Make coffee',
    });
    expect(changed[1]).toMatchObject({ behavior: 'Make coffee', rating: 'neutral' });
    expect(
      expectIdempotent(OutboxKind.DeleteScorecardItem, changed, { id: ID, name: 'Make coffee' }),
    ).toEqual(items);
  });

  it('contract: signing stamps the date once, and keeps an earlier one', () => {
    const habitId = testContract().habitId;
    const input = {
      commitment: 'Run',
      consequence: 'Donate',
      partnerName: null,
      signed: true,
    };
    const signed = expectIdempotent(OutboxKind.SaveContract, [], {
      habitId,
      input,
      savedAt: NOW,
      name: 'Morning run',
    });
    expect(signed).toEqual([expect.objectContaining({ habitId, signedAt: NOW, createdAt: NOW })]);

    // Re-applied on the server's copy (signed earlier), the server's date stays.
    const server = [testContract({ habitId, signedAt: '2026-11-20T09:00:00.000Z' })];
    expect(
      apply(OutboxKind.SaveContract, server, { habitId, input, savedAt: NOW, name: 'Run' })[0]
        ?.signedAt,
    ).toBe('2026-11-20T09:00:00.000Z');

    expect(
      expectIdempotent(OutboxKind.DeleteContract, signed, { habitId, name: 'Morning run' }),
    ).toEqual([]);
  });

  it('environment: spaces and cues', () => {
    const bedroom = testSpace({ cues: [testCue()] });
    const desk = expectIdempotent(OutboxKind.CreateSpace, [bedroom], {
      id: ID,
      input: { name: 'Desk', kind: 'place' },
      createdAt: NOW,
    });
    expect(desk[1]).toMatchObject({ name: 'Desk', sortOrder: 1, cues: [] });

    const reordered = expectIdempotent(OutboxKind.ReorderSpaces, desk, { ids: [ID, bedroom.id] });
    expect(reordered.map((space) => [space.name, space.sortOrder])).toEqual([
      ['Bedroom', 1],
      ['Desk', 0],
    ]);

    const withCue = expectIdempotent(OutboxKind.CreateCue, reordered, {
      id: ID,
      input: { spaceId: ID, text: 'Notebook open', effect: 'helps', change: 'Leave it out' },
      createdAt: NOW,
    });
    expect(withCue[1]?.cues).toEqual([
      expect.objectContaining({ id: ID, text: 'Notebook open', changeDoneOn: null }),
    ]);

    const done = expectIdempotent(OutboxKind.UpdateCue, withCue, {
      id: ID,
      spaceId: ID,
      patch: { changeDoneOn: '2026-12-02' },
      name: 'Notebook open',
    });
    expect(done[1]?.cues[0]?.changeDoneOn).toBe('2026-12-02');
    // Clearing the change clears its done date (the shared rule).
    const cleared = apply(OutboxKind.UpdateCue, done, {
      id: ID,
      spaceId: ID,
      patch: { change: null },
      name: 'Notebook open',
    });
    expect(cleared[1]?.cues[0]).toMatchObject({ change: null, changeDoneOn: null });

    const noCue = expectIdempotent(OutboxKind.DeleteCue, done, {
      id: ID,
      spaceId: ID,
      name: 'Notebook open',
    });
    expect(noCue[1]?.cues).toEqual([]);
    expect(
      expectIdempotent(OutboxKind.DeleteSpace, noCue, { id: ID, name: 'Desk' }).map((s) => s.id),
    ).toEqual([bedroom.id]);
  });

  it('periodic review draft: saved, replaced, never over a completed review', () => {
    const reflection = { ...EMPTY_PERIOD_REFLECTION, wins: 'Ran' };
    const variables = { kind: 'monthly', period: '2026-11', reflection, savedAt: NOW };
    const drafts = expectIdempotent<SavedPeriodicReview[]>(
      OutboxKind.SavePeriodicDraft,
      [],
      variables,
    );
    expect(drafts).toEqual([
      expect.objectContaining({ status: 'draft', reflection, stats: null, updatedAt: NOW }),
    ]);

    const completed: SavedPeriodicReview = {
      ...drafts[0]!,
      status: 'completed',
      completedAt: NOW,
    };
    expect(apply(OutboxKind.SavePeriodicDraft, [completed], variables)).toEqual([completed]);
  });
});

describe('deletes are safe to repeat', () => {
  afterEach(() => clearSession());

  it('counts “already gone” (404) as done, but not other failures', async () => {
    startSession(authResponse());
    const scorecard = scorecardRoutes([]);
    const contracts = contractRoutes([]);
    const environment = environmentRoutes([]);
    const api = mockApi({ ...scorecard.routes, ...contracts.routes, ...environment.routes });
    api.on('DELETE /scorecard/:id', {
      status: 404,
      body: { error: { code: 'NOT_FOUND', message: 'Scorecard item not found' } },
    });

    const send = (kind: keyof typeof outboxOperations, variables: unknown) =>
      (outboxOperations[kind].send as (variables: unknown) => Promise<unknown>)(variables);
    await expect(send(OutboxKind.DeleteScorecardItem, { id: ID, name: 'x' })).resolves.toBe(
      undefined,
    );
    await expect(
      send(OutboxKind.DeleteContract, { habitId: ID, name: 'x' }),
    ).resolves.toBeUndefined();

    api.on('DELETE /environment/cues/:id', {
      status: 500,
      body: { error: { code: 'INTERNAL', message: 'Oops' } },
    });
    await expect(
      send(OutboxKind.DeleteCue, { id: ID, spaceId: ID, name: 'x' }),
    ).rejects.toMatchObject({ status: 500 });
  });
});
