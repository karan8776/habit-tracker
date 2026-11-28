import { ReadinessResponseSchema } from '@habit/shared';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from './client';

export type ApiStatus =
  | { state: 'checking' }
  | { state: 'healthy' }
  | { state: 'degraded'; failing: string[] }
  | { state: 'unreachable' };

const POLL_INTERVAL_MS = 30_000;

/**
 * Checks `/ready` (API + database) on mount, every 30 s, when the tab regains focus and when the
 * device comes back online. Phase 1 replaces this with TanStack Query and the sync indicator.
 */
export function useApiStatus(pollIntervalMs = POLL_INTERVAL_MS): {
  status: ApiStatus;
  refresh: () => void;
} {
  const [status, setStatus] = useState<ApiStatus>({ state: 'checking' });
  const [attempt, setAttempt] = useState(0);
  const refresh = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest('/ready', ReadinessResponseSchema, {
      acceptStatuses: [503],
      signal: controller.signal,
    })
      .then((readiness) => {
        setStatus(
          readiness.status === 'ok'
            ? { state: 'healthy' }
            : { state: 'degraded', failing: Object.keys(readiness.error ?? {}) },
        );
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        console.warn('API status check failed', error);
        setStatus({ state: 'unreachable' });
      });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    const timer = window.setInterval(refresh, pollIntervalMs);
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [pollIntervalMs, refresh]);

  return { status, refresh };
}
