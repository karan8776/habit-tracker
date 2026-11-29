import { ReadinessResponseSchema } from '@habit/shared';
import { useQuery } from '@tanstack/react-query';
import { apiRequest } from './client';
import { queryKeys } from './query-keys';

export type ApiStatus =
  | { state: 'checking' }
  | { state: 'healthy' }
  | { state: 'degraded'; failing: string[] }
  | { state: 'unreachable' };

const POLL_INTERVAL_MS = 30_000;

/**
 * Checks `/ready` (API + database): on mount, every 30 s, on focus and on reconnect.
 * Not persisted, and it runs even offline, so "unreachable" shows instead of waiting.
 */
export function useApiStatus(pollIntervalMs = POLL_INTERVAL_MS): {
  status: ApiStatus;
  refresh: () => void;
} {
  const query = useQuery({
    queryKey: queryKeys.readiness,
    queryFn: ({ signal }) =>
      apiRequest('/ready', ReadinessResponseSchema, { auth: false, acceptStatuses: [503], signal }),
    refetchInterval: pollIntervalMs,
    networkMode: 'always',
    retry: false,
    meta: { persist: false },
  });

  let status: ApiStatus = { state: 'checking' };
  if (query.isError) {
    if (!query.isFetching) status = { state: 'unreachable' };
  } else if (query.data) {
    status =
      query.data.status === 'ok'
        ? { state: 'healthy' }
        : { state: 'degraded', failing: Object.keys(query.data.error ?? {}) };
  }

  return { status, refresh: () => void query.refetch() };
}
