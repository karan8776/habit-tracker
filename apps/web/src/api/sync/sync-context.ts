import { useQuery } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import type { SyncClient } from './pull';

export const SyncContext = createContext<SyncClient | null>(null);

export function useSync(): SyncClient {
  const sync = useContext(SyncContext);
  if (!sync) throw new Error('useSync must be used inside <AppProviders>');
  return sync;
}

/** Keeps the device in sync while someone is signed in (see `SyncClient`). */
export function useSyncDriver(enabled: boolean): void {
  const sync = useSync();
  useQuery({ ...sync.driver(), enabled });
}
