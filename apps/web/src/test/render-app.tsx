import { QueryClient } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { memoryOutboxStorage } from '../api/persistence';
import { Outbox } from '../api/sync/outbox';
import { outboxOperations } from '../api/sync/operations';
import { AppProviders } from '../app/AppProviders';
import { routes } from '../app/routes';

/** Renders the whole app (providers, auth, router) at `path`, against a mocked `fetch`. */
export function renderApp(path = '/') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, refetchInterval: false, gcTime: Infinity } },
  });
  const outbox = new Outbox({
    storage: memoryOutboxStorage(),
    queryClient,
    operations: outboxOperations,
    retryDelaysMs: [10],
    channelName: null,
  });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(
    <AppProviders queryClient={queryClient} outbox={outbox}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return { ...view, router, queryClient, outbox };
}
