import { onlineManager, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useSyncExternalStore } from 'react';
import type { Outbox, OutboxState } from './outbox';

export const OutboxContext = createContext<Outbox | null>(null);

export function useOutbox(): Outbox {
  const outbox = useContext(OutboxContext);
  if (!outbox) throw new Error('useOutbox must be used inside <AppProviders>');
  return outbox;
}

/** The queue's state (pending changes, phase, rejected changes), re-rendering when it changes. */
export function useOutboxState(): OutboxState {
  const outbox = useOutbox();
  return useSyncExternalStore(outbox.subscribe, outbox.getState);
}

/** How a "sync now" went: all sent and refetched, no connection, or something is still waiting. */
export type SyncNowResult = 'synced' | 'offline' | 'failed';

/**
 * Sync now (Today's pull to refresh): sends the queued changes, then refetches every query on
 * screen. Offline it does nothing (the queries would wait for a connection), and says so.
 */
export function useSyncNow(): () => Promise<SyncNowResult> {
  const outbox = useOutbox();
  const queryClient = useQueryClient();
  return useCallback(async () => {
    if (!onlineManager.isOnline()) return 'offline';
    const started = Date.now();
    await outbox.flush();
    await queryClient.refetchQueries({ type: 'active' });
    const failed = queryClient
      .getQueryCache()
      .findAll({ type: 'active' })
      .some((query) => query.state.status === 'error' && query.state.errorUpdatedAt >= started);
    // A change still queued is waiting for a retry (the sync pill says how many).
    return failed || outbox.getState().entries.length > 0 ? 'failed' : 'synced';
  }, [outbox, queryClient]);
}
