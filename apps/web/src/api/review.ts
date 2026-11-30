import {
  type ReviewCompleteRequest,
  type ReviewDraftInput,
  ReviewListResponseSchema,
  type WeeklyReview,
  WeeklyReviewSchema,
} from '@habit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { apiRequest } from './client';
import { queryKeys } from './query-keys';
import { useOutbox } from './sync/outbox-context';
import { OutboxKind, type SaveDraftVariables } from './sync/operations';

/*
 * Resource hooks for Module 4 (weekly reviews). The scoreboard itself is never fetched: it's
 * computed on the device from the same cached habits, check-ins and slip-ups the Tracker and
 * Slip-up Planner already hold (features/review/preview.ts), so it works offline too. Only the
 * saved review — reflections, decisions, focus, rating — is a resource here, kept whole like
 * plans and slip-ups (one a week, so even a couple of years of history is a short list).
 */

/** Every saved review (drafts and completed), newest first. */
export function useReviews() {
  const outbox = useOutbox();
  return useQuery({
    queryKey: queryKeys.reviews,
    queryFn: async ({ signal }) =>
      outbox.withPendingChanges(
        queryKeys.reviews,
        (await apiRequest('/reviews?limit=100', ReviewListResponseSchema, { signal })).items,
      ),
  });
}

/** One week's saved review, from the list (so it's there offline and after an optimistic save). */
export function useReview(weekStart: string | undefined) {
  const reviews = useReviews();
  return { ...reviews, data: reviews.data?.find((review) => review.weekStart === weekStart) };
}

const warn = (error: unknown) => console.warn('Could not queue the review draft', error);

/** Saves the wizard's draft through the outbox: shown at once, works offline, synced later. */
export function useSaveReviewDraft(): (weekStart: string, draft: ReviewDraftInput) => void {
  const outbox = useOutbox();
  const reviews = useReviews();
  return useCallback(
    (weekStart: string, draft: ReviewDraftInput) => {
      const existing = reviews.data?.find((review) => review.weekStart === weekStart);
      const variables: SaveDraftVariables = {
        weekStart,
        version: existing?.version,
        draft,
        createdAt: new Date().toISOString(),
      };
      outbox.enqueue(OutboxKind.SaveReviewDraft, variables).catch(warn);
    },
    [outbox, reviews.data],
  );
}

/**
 * A direct, unmediated read of the saved review (not the cached list): used right before
 * `complete()` so its `If-Match` reads the server's own version and can't race a draft save
 * still on its way through the outbox.
 */
export function fetchReview(weekStart: string): Promise<WeeklyReview> {
  return apiRequest(`/reviews/${encodeURIComponent(weekStart)}`, WeeklyReviewSchema);
}

/**
 * `POST /reviews/:weekStart/complete`: online only (§5 rule 3 — the stats must be authoritative).
 * Disable the button offline rather than queue it.
 */
export function useCompleteReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      weekStart,
      version,
      request,
    }: {
      weekStart: string;
      version: number;
      request: ReviewCompleteRequest;
    }) =>
      apiRequest(`/reviews/${encodeURIComponent(weekStart)}/complete`, WeeklyReviewSchema, {
        method: 'POST',
        json: request,
        headers: { 'If-Match': String(version) },
      }),
    // The habits a decision touched (level, schedule, status) changed on the server too.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.reviews });
      void queryClient.invalidateQueries({ queryKey: queryKeys.habits });
    },
  });
}

export type { WeeklyReview };
