import { notifyManager, onlineManager } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import {
  createCachePersister,
  indexedDbOutboxStorage,
  memoryOutboxStorage,
} from './api/persistence';
import { createQueryClient } from './api/query-client';
import { Outbox } from './api/sync/outbox';
import { outboxOperations } from './api/sync/operations';
import { AppProviders } from './app/AppProviders';
import { routes } from './app/routes';
import './styles/index.css';

const hasIndexedDb = typeof indexedDB !== 'undefined';

// TanStack Query assumes "online" until the first offline event: start from the real state.
onlineManager.setOnline(navigator.onLine);
// Deliver cache updates in the same task (not a later setTimeout), so an optimistic change to a
// controlled input (a preference radio, a check-in) shows in the frame the user taps it.
notifyManager.setScheduler(queueMicrotask);

const queryClient = createQueryClient();
const outbox = new Outbox({
  storage: hasIndexedDb ? indexedDbOutboxStorage() : memoryOutboxStorage(),
  queryClient,
  operations: outboxOperations,
});
const router = createBrowserRouter(routes);

// iOS Safari only shows :active (the `press` feedback on every control) on pages that listen for
// touches; a passive listener costs nothing.
document.addEventListener('touchstart', () => {}, { passive: true });

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element in index.html');

createRoot(root).render(
  <StrictMode>
    <AppProviders
      queryClient={queryClient}
      outbox={outbox}
      {...(hasIndexedDb && { persister: createCachePersister() })}
    >
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
