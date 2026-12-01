import {
  type ScorecardItem,
  type ScorecardItemInput,
  ScorecardItemSchema,
  type ScorecardItemPatch,
  ScorecardListResponseSchema,
  sortScorecard,
} from '@habit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest, NoContentSchema } from './client';
import { queryKeys } from './query-keys';

/*
 * Resource hooks for the Habits Scorecard. It is an awareness exercise done once in a while, so
 * it is online only (changes are not queued in the outbox); the last list stays readable offline.
 */

/** The scorecard in day order (by time of day, then as added). */
export function useScorecard() {
  return useQuery({
    queryKey: queryKeys.scorecard,
    queryFn: async ({ signal }) =>
      sortScorecard(
        (await apiRequest('/scorecard', ScorecardListResponseSchema, { signal })).items,
      ),
  });
}

/** Add, change and remove behaviours. Each writes the server's answer into the cached list. */
export function useScorecardActions() {
  const queryClient = useQueryClient();
  const write = (change: (items: ScorecardItem[]) => ScorecardItem[]) =>
    queryClient.setQueryData<ScorecardItem[]>(queryKeys.scorecard, (items) =>
      sortScorecard(change(items ?? [])),
    );

  const add = useMutation({
    mutationFn: ({ id, input }: { id: string; input: ScorecardItemInput }) =>
      apiRequest(`/scorecard/${id}`, ScorecardItemSchema, { method: 'PUT', json: input }),
    onSuccess: (item) => write((items) => [...items.filter((it) => it.id !== item.id), item]),
  });

  const update = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: ScorecardItemPatch }) =>
      apiRequest(`/scorecard/${id}`, ScorecardItemSchema, { method: 'PATCH', json: patch }),
    onSuccess: (item) => write((items) => items.map((it) => (it.id === item.id ? item : it))),
  });

  const remove = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/scorecard/${id}`, NoContentSchema, { method: 'DELETE' }),
    onSuccess: (_data, id) => write((items) => items.filter((it) => it.id !== id)),
  });

  return { add, update, remove };
}
