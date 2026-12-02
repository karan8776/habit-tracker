import {
  type ScorecardItem,
  type ScorecardItemInput,
  type ScorecardItemPatch,
  ScorecardListResponseSchema,
  sortScorecard,
} from '@habit/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { apiRequest } from './client';
import { queryKeys } from './query-keys';
import { useOutbox } from './sync/outbox-context';
import { OutboxKind } from './sync/operations';

/*
 * Resource hooks for the Habits Scorecard. Every change goes through the outbox: it shows at once,
 * works offline and is sent when the device is back online (docs/06-api-and-sync.md §5).
 */

/** The scorecard in day order (by time of day, then as added). */
export function useScorecard() {
  const outbox = useOutbox();
  return useQuery({
    queryKey: queryKeys.scorecard,
    queryFn: async ({ signal }) =>
      outbox.withPendingChanges(
        queryKeys.scorecard,
        (await apiRequest('/scorecard', ScorecardListResponseSchema, { signal })).items,
      ),
    select: sortScorecard,
  });
}

const warn = (error: unknown) => console.warn('Could not queue the scorecard change', error);

/** Add, change and remove behaviours. Each shows at once and is sent in the background. */
export function useScorecardActions() {
  const outbox = useOutbox();
  return useMemo(() => {
    const enqueue = (kind: string, variables: unknown) =>
      void outbox.enqueue(kind, variables).catch(warn);
    return {
      /** Returns the new item's id. */
      add: (input: ScorecardItemInput, id: string = crypto.randomUUID()): string => {
        enqueue(OutboxKind.CreateScorecardItem, {
          id,
          input,
          createdAt: new Date().toISOString(),
        });
        return id;
      },
      update: (item: ScorecardItem, patch: ScorecardItemPatch) =>
        enqueue(OutboxKind.UpdateScorecardItem, { id: item.id, patch, name: item.behavior }),
      remove: (item: ScorecardItem) =>
        enqueue(OutboxKind.DeleteScorecardItem, { id: item.id, name: item.behavior }),
    };
  }, [outbox]);
}
