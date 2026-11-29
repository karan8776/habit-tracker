import { QueryClient } from '@tanstack/react-query';
import { isTransientError } from './http';

/** While a screen is visible, its data is refreshed this often (docs/06-api-and-sync.md §5, row 2). */
export const REFETCH_INTERVAL_MS = 60_000;

/**
 * The server is the source of truth and every device is a cache of it: data is refetched
 * whenever a screen mounts, the window regains focus, the device reconnects, and every
 * 60 seconds while visible. Cached data is persisted for 30 days for offline use.
 *
 * `gcTime` is Infinity: cached data stays in memory while the app is open (one user's data is
 * small, and logging out clears it). It can't be the 30 days: timers overflow above 2^31 - 1 ms
 * (about 24.8 days) and fire at once, which would drop every query no screen is showing, including
 * everything just restored from the device, so the app would open offline with nothing.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 0,
        gcTime: Infinity,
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
