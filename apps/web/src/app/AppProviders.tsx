import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { type Persister, PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { CACHE_MAX_AGE_MS, CACHE_VERSION } from '../api/persistence';
import type { Outbox } from '../api/sync/outbox';
import { OutboxContext } from '../api/sync/outbox-context';
import { SyncClient } from '../api/sync/pull';
import { SyncContext } from '../api/sync/sync-context';
import { MotionProvider } from '../components/motion/MotionProvider';
import { drafts } from '../lib/drafts';
import { AuthProvider } from './auth/AuthProvider';
import { applyTheme } from './theme';

interface AppProvidersProps {
  queryClient: QueryClient;
  outbox: Outbox;
  /** Persists the query cache (IndexedDB). Tests leave it out. */
  persister?: Persister;
  children: ReactNode;
}

/**
 * Server state (TanStack Query), its on-device cache, the outbox and the session, wired together
 * (docs/06-api-and-sync.md §5), plus animation (docs/08-mobile-app-experience.md §5).
 */
export function AppProviders({ queryClient, outbox, persister, children }: AppProvidersProps) {
  useEffect(() => outbox.start(), [outbox]);
  const [sync] = useState(() => new SyncClient(queryClient, outbox));

  const clearLocalData = useCallback(async () => {
    await queryClient.cancelQueries();
    queryClient.clear();
    await Promise.all([outbox.clear(), persister?.removeClient()]);
    drafts.clearAll();
    applyTheme('system');
  }, [outbox, persister, queryClient]);

  const app = (
    <OutboxContext value={outbox}>
      <SyncContext value={sync}>
        <AuthProvider outbox={outbox} clearLocalData={clearLocalData}>
          <MotionProvider>{children}</MotionProvider>
        </AuthProvider>
      </SyncContext>
    </OutboxContext>
  );

  if (!persister) return <QueryClientProvider client={queryClient}>{app}</QueryClientProvider>;

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister,
        maxAge: CACHE_MAX_AGE_MS,
        buster: CACHE_VERSION,
        dehydrateOptions: {
          shouldDehydrateQuery: (query) =>
            query.state.status === 'success' && query.meta?.['persist'] !== false,
        },
      }}
      // The cache is back: show the changes the outbox still holds on top of it, and send them.
      onSuccess={() => {
        void outbox.reapplyPendingChanges();
        void outbox.flush();
      }}
    >
      {app}
    </PersistQueryClientProvider>
  );
}
