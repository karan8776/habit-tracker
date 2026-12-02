import {
  buildPeriodStats,
  type LocalDate,
  type PeriodCompleteBody,
  type PeriodicReview,
  periodicReviewOf,
  PeriodicReviewListSchema,
  PeriodicReviewSchema,
  type PeriodKind,
  type PeriodReflection,
  periodStatsToShow,
  type SavedPeriodicReview,
} from '@habit/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import { apiRequest } from './client';
import { queryKeys } from './query-keys';
import { useOutbox } from './sync/outbox-context';
import { OutboxKind, type SavePeriodicDraftVariables } from './sync/operations';
import { useTrackerFacts } from './tracker-facts';

/*
 * Monthly and annual reviews. The saved ones are a short list (about 13 a year), kept whole on the
 * device like the weekly reviews; a draft's stats are computed on the device from the Tracker's
 * cached data (the same shared rules as the API), and a completed review shows its frozen stats.
 * So any review opens offline, and drafts are saved through the outbox. Completing one stays
 * online only: it freezes the stats on the server.
 */

const path = (kind: PeriodKind, period: string) => `/periodic-reviews/${kind}/${period}`;

/** Every saved review (drafts and completed), whole. */
export function usePeriodicReviews() {
  const outbox = useOutbox();
  return useQuery({
    queryKey: queryKeys.periodicReviews,
    queryFn: async ({ signal }) =>
      outbox.withPendingChanges(
        queryKeys.periodicReviews,
        (await apiRequest('/periodic-reviews', PeriodicReviewListSchema, { signal })).items,
      ),
  });
}

/** One month or year: the saved review (or an empty draft) with its stats. */
export function usePeriodicReview(kind: PeriodKind, period: string, today: LocalDate) {
  const reviews = usePeriodicReviews();
  const facts = useTrackerFacts();
  const data = useMemo<PeriodicReview | undefined>(() => {
    if (!reviews.data || !facts.data) return undefined;
    const { habits, entries, slipUps, plans, identities, settings } = facts.data;
    const saved =
      reviews.data.find((review) => review.kind === kind && review.period === period) ?? null;
    const stats = periodStatsToShow(saved, () =>
      buildPeriodStats(
        habits,
        entries,
        slipUps,
        plans,
        identities.filter((identity) => identity.status === 'active'),
        { today, weekStartsOn: settings.weekStartsOn, kind, period },
      ),
    );
    return periodicReviewOf(kind, period, saved, stats, today);
  }, [reviews.data, facts.data, kind, period, today]);

  return {
    data,
    error: reviews.error ?? facts.error,
    refetch: () => {
      void reviews.refetch();
      facts.refetch();
    },
  };
}

const warn = (error: unknown) => console.warn('Could not queue the review draft', error);

/** Saves a draft through the outbox: shown at once, works offline, sent when back online. */
export function useSavePeriodicDraft(): (
  kind: PeriodKind,
  period: string,
  reflection: PeriodReflection,
) => void {
  const outbox = useOutbox();
  return useCallback(
    (kind, period, reflection) => {
      const variables: SavePeriodicDraftVariables = {
        kind,
        period,
        reflection,
        savedAt: new Date().toISOString(),
      };
      outbox.enqueue(OutboxKind.SavePeriodicDraft, variables).catch(warn);
    },
    [outbox],
  );
}

/** The saved form of a review the server answered with. */
const savedOf = (review: PeriodicReview): SavedPeriodicReview => ({
  kind: review.kind,
  period: review.period,
  status: review.status,
  reflection: review.reflection,
  stats: review.status === 'completed' ? review.stats : null,
  rate: review.status === 'completed' ? review.stats.insights.overall.rate : null,
  completedAt: review.completedAt,
  updatedAt: review.updatedAt ?? new Date().toISOString(),
});

/**
 * `POST …/complete`: online only (it freezes the stats on the server), so disable it offline
 * rather than queue it. Drafts still waiting in the outbox are sent first, so none can arrive after
 * the review is completed and be refused.
 */
export function useCompletePeriodicReview(kind: PeriodKind, period: string) {
  const outbox = useOutbox();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: PeriodCompleteBody) => {
      await outbox.flush();
      return apiRequest(`${path(kind, period)}/complete`, PeriodicReviewSchema, {
        method: 'POST',
        json: body,
      });
    },
    onSuccess: (review) => {
      queryClient.setQueryData<SavedPeriodicReview[]>(queryKeys.periodicReviews, (reviews) => [
        ...(reviews ?? []).filter((item) => item.kind !== kind || item.period !== period),
        savedOf(review),
      ]);
      void queryClient.invalidateQueries({ queryKey: queryKeys.periodicReviews });
    },
  });
}
