import { type InsightsQuery, InsightsSchema } from '@habit/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiRequest } from './client';
import { queryKeys } from './query-keys';

/**
 * The Insights dashboard for the last `days` days. It is computed on the server (the same shared
 * rules as the Tracker), so it's online only; the last loaded window stays readable offline, and
 * switching the window keeps the previous numbers on screen until the new ones arrive.
 */
export function useInsights(days: InsightsQuery['days']) {
  return useQuery({
    queryKey: queryKeys.insights(days),
    queryFn: ({ signal }) => apiRequest(`/insights?days=${days}`, InsightsSchema, { signal }),
    placeholderData: keepPreviousData,
  });
}
