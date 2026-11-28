import { QueryClient } from '@tanstack/react-query';
import { isTransientError } from './http';
import { CACHE_MAX_AGE_MS } from './persistence';

/** While a screen is visible, its data is refreshed this often (docs/06-api-and-sync.md §5, row 2). */
export const REFETCH_INTERVAL_MS = 60_000;

/**
 * The server is the source of truth and every device is a cache of it: data is refetched
 * whenever a screen mounts, the window regains focus, the device reconnects, and every
 * 60 seconds while visible. Cached data stays (and is persisted) for 30 days for offline use.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 0,
        gcTime: CACHE_MAX_AGE_MS,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        refetchInterval: REFETCH_INTERVAL_MS,
        refetchIntervalInBackground: false,
        // Network blips and 5xx are retried twice. A 4xx answer won't change by retrying.
        retry: (failureCount, error) => isTransientError(error) && failureCount < 2,
      },
      mutations: { retry: false },
    },
  });
}
