import {
  type PeriodCompleteBody,
  type PeriodDraftBody,
  type PeriodKind,
  PeriodicReviewListSchema,
  PeriodicReviewSchema,
} from '@habit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from './client';
import { queryKeys } from './query-keys';

/*
 * Monthly and annual reviews. Their stats are computed on the server (the same shared rules as the
 * Tracker), and completing one freezes them, so these are online only; the last loaded review
 * stays readable offline.
 */

const path = (kind: PeriodKind, period: string) => `/periodic-reviews/${kind}/${period}`;

/** Saved reviews, newest first. */
export function usePeriodicReviews() {
  return useQuery({
    queryKey: queryKeys.periodicReviews,
    queryFn: async ({ signal }) =>
      (await apiRequest('/periodic-reviews', PeriodicReviewListSchema, { signal })).items,
  });
}

/** One month or year: the saved review, or live stats with an empty reflection. */
export function usePeriodicReview(kind: PeriodKind, period: string) {
  return useQuery({
    queryKey: queryKeys.periodicReview(kind, period),
    queryFn: ({ signal }) => apiRequest(path(kind, period), PeriodicReviewSchema, { signal }),
  });
}

/** Save a draft or complete the review; both put the answer into the cache. */
export function usePeriodicReviewActions(kind: PeriodKind, period: string) {
  const queryClient = useQueryClient();
  const done = (review: unknown) => {
    queryClient.setQueryData(queryKeys.periodicReview(kind, period), review);
    void queryClient.invalidateQueries({ queryKey: queryKeys.periodicReviews });
  };

  const saveDraft = useMutation({
    mutationFn: (body: PeriodDraftBody) =>
      apiRequest(path(kind, period), PeriodicReviewSchema, { method: 'PUT', json: body }),
    onSuccess: done,
  });
  const complete = useMutation({
    mutationFn: (body: PeriodCompleteBody) =>
      apiRequest(`${path(kind, period)}/complete`, PeriodicReviewSchema, {
        method: 'POST',
        json: body,
      }),
    onSuccess: done,
  });
  return { saveDraft, complete };
}
