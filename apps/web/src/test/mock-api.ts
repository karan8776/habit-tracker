import type { AuthResponse, Session, Settings, User } from '@habit/shared';
import { vi } from 'vitest';
import { designerRoutes } from './mock-designer-api';
import { reviewRoutes } from './mock-review-api';
import { trackerRoutes } from './mock-tracker-api';

export interface MockRequest {
  method: string;
  /** Path after /api/v1, e.g. "/me/settings". */
  path: string;
  body: unknown;
  headers: Headers;
  /** Values of `:name` segments when the route is a pattern, e.g. "PUT /habits/:id". */
  params: Record<string, string>;
  /** The query string, e.g. `from` in "GET /entries?from=2026-11-01". */
  query: URLSearchParams;
}

export interface MockResponse {
  status?: number;
  /** JSON body. Leave out for 204 No Content. */
  body?: unknown;
}

export type MockRoute =
  MockResponse | ((request: MockRequest) => MockResponse | Promise<MockResponse>);

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Matches "PUT /habits/123" against "PUT /habits/:id". Exact routes win over patterns. */
function findRoute(
  routes: Record<string, MockRoute>,
  method: string,
  path: string,
): { route: MockRoute; params: Record<string, string> } | undefined {
  const exact = routes[`${method} ${path}`];
  if (exact) return { route: exact, params: {} };
  const segments = path.split('/');
  for (const [key, route] of Object.entries(routes)) {
    const [routeMethod, routePath = ''] = key.split(' ');
    const pattern = routePath.split('/');
    if (routeMethod !== method || pattern.length !== segments.length) continue;
    const params: Record<string, string> = {};
    const matches = pattern.every((part, i) => {
      if (part.startsWith(':')) {
        params[part.slice(1)] = decodeURIComponent(segments[i]!);
        return true;
      }
      return part === segments[i];
    });
    if (matches) return { route, params };
  }
  return undefined;
}

/** Answers a GET route of the fake API internally (not recorded as a call). */
async function answer(routes: Record<string, MockRoute>, pathAndQuery: string) {
  const url = new URL(pathAndQuery, 'http://localhost');
  const found = findRoute(routes, 'GET', url.pathname);
  if (!found) return { status: 404, body: undefined };
  const { route, params } = found;
  const request: MockRequest = {
    method: 'GET',
    path: url.pathname,
    body: undefined,
    headers: new Headers(),
    params,
    query: url.searchParams,
  };
  const response = typeof route === 'function' ? await route(request) : route;
  return { status: response.status ?? 200, body: response.body };
}

/**
 * `GET /sync/pull`, made from the fake API's list routes, so every test's routes (and their
 * overrides) feed the sync: always everything (`full`). A route that isn't mocked is an empty
 * collection; one that fails makes the pull fail the same way.
 */
async function syncPull(
  routes: Record<string, MockRoute>,
): Promise<MockResponse & { status: number }> {
  const sources: [string, string, (body: never) => unknown][] = [
    ['settings', '/me/settings', (body) => body],
    ['identities', '/identities', (body: { items: unknown[] }) => body.items],
    ['habits', '/habits', (body: { items: unknown[] }) => body.items],
    ['entries', '/entries?from=1900-01-01', (body: { items: unknown[] }) => body.items],
    ['plans', '/plans', (body: { items: unknown[] }) => body.items],
    ['slipUps', '/slip-ups?from=1900-01-01', (body: { items: unknown[] }) => body.items],
    ['reviews', '/reviews?limit=100', (body: { items: unknown[] }) => body.items],
    ['periodicReviews', '/periodic-reviews', (body: { items: unknown[] }) => body.items],
    ['scorecard', '/scorecard', (body: { items: unknown[] }) => body.items],
    ['contracts', '/contracts', (body: { items: unknown[] }) => body.items],
    ['spaces', '/environment', (body: { spaces: { cues: unknown[] }[] }) => body.spaces],
  ];
  const pull: Record<string, unknown> = { cursor: new Date().toISOString(), full: true };
  for (const [name, path, read] of sources) {
    const { status, body } = await answer(routes, path);
    if (status === 404) {
      pull[name] = name === 'settings' ? null : { changed: [], deleted: [] };
      continue;
    }
    if (status >= 300) return { status, body };
    const value = read(body as never);
    pull[name] = name === 'settings' ? value : { changed: value, deleted: [] };
  }
  const spaces = (pull['spaces'] as { changed: { cues: unknown[] }[] }).changed;
  pull['spaces'] = { changed: spaces.map(({ cues: _cues, ...space }) => space), deleted: [] };
  pull['cues'] = { changed: spaces.flatMap((space) => space.cues), deleted: [] };
  return { status: 200, body: pull };
}

/**
 * Replaces `fetch` with a tiny fake API: routes are keyed "METHOD /path" (after /api/v1), and may
 * use `:name` segments. Unknown routes answer 404 in the standard error format. Every call is
 * recorded.
 */
export function mockApi(initialRoutes: Record<string, MockRoute> = {}) {
  const routes = { ...initialRoutes };
  const calls: MockRequest[] = [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const href = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
    const url = new URL(href, 'http://localhost');
    const method = (init?.method ?? 'GET').toUpperCase();
    const path = url.pathname.replace(/^\/api\/v1/, '');
    const found = findRoute(routes, method, path);
    const request: MockRequest = {
      method,
      path,
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      headers: new Headers(init?.headers),
      params: found?.params ?? {},
      query: url.searchParams,
    };
    calls.push(request);

    if (!found && method === 'GET' && path === '/sync/pull') {
      const pulled = await syncPull(routes);
      return json(pulled.body, pulled.status);
    }
    const route = found?.route;
    if (!route) {
      return json(
        { error: { code: 'NOT_FOUND', message: `No mock for ${request.method} ${request.path}` } },
        404,
      );
    }
    const response = typeof route === 'function' ? await route(request) : route;
    const status = response.status ?? (response.body === undefined ? 204 : 200);
    return response.body === undefined
      ? new Response(null, { status })
      : json(response.body, status);
  });
  vi.stubGlobal('fetch', fetchMock);

  return {
    calls,
    fetchMock,
    /** Adds or replaces a route. */
    on(route: string, response: MockRoute) {
      routes[route] = response;
    },
    /** Calls to one route, e.g. `api.callsTo('PATCH /me/settings')` or `'PUT /habits/:id'`. */
    callsTo(route: string) {
      return calls.filter(
        (call) =>
          `${call.method} ${call.path}` === route ||
          findRoute({ [route]: {} }, call.method, call.path) !== undefined,
      );
    },
  };
}

export type MockApi = ReturnType<typeof mockApi>;

/* ---------- Fixtures ---------- */

export const testUser: User = {
  id: '01a222d2-ac0b-7206-8e57-e75ae721b9ab',
  email: 'karan@example.com',
  name: 'Karan',
  createdAt: '2026-11-01T08:00:00.000Z',
};

export const authResponse = (user: User = testUser, accessToken = 'access-1'): AuthResponse => ({
  accessToken,
  expiresIn: 900,
  user,
});

export const testSettings: Settings = {
  weekStartsOn: 1,
  reviewDay: 0,
  timezone: 'UTC',
  theme: 'system',
  onboardingDone: true,
  updatedAt: '2026-11-28T08:00:00.000Z',
};

export const testSessions: Session[] = [
  {
    id: '0b9c8f4e-6a0d-4b5e-9a37-2f1c5d7e8a90',
    deviceName: 'Chrome on Android',
    createdAt: '2026-11-01T08:00:00.000Z',
    lastUsedAt: new Date().toISOString(),
    expiresAt: '2026-12-28T08:00:00.000Z',
    current: true,
  },
  {
    id: '7d2e1c3b-1f4a-4c9b-8e6d-5a4b3c2d1e0f',
    deviceName: 'Firefox on Windows',
    createdAt: '2026-11-20T08:00:00.000Z',
    lastUsedAt: '2026-11-27T08:00:00.000Z',
    expiresAt: '2026-12-27T08:00:00.000Z',
    current: false,
  },
];

/** Account data routes, answered as `testUser`. Patching settings is remembered. */
export function accountRoutes(): Record<string, MockRoute> {
  let settings = { ...testSettings };
  return {
    'POST /auth/logout': { status: 204 },
    'GET /me': { body: testUser },
    'GET /me/settings': () => ({ body: settings }),
    'PATCH /me/settings': ({ body }) => {
      settings = {
        ...settings,
        ...(body as Partial<Settings>),
        updatedAt: new Date().toISOString(),
      };
      return { body: settings };
    },
    'GET /auth/sessions': { body: { items: testSessions } },
    'GET /ready': { body: { status: 'ok', details: { database: { status: 'up' } } } },
  };
}

/**
 * The API as a signed-in user sees it (the refresh cookie is valid), with no habits yet.
 * Pass `designerRoutes(state).routes` (or `trackerRoutes(state).routes`, which also has the
 * check-ins) in `overrides` to start with some.
 */
export function signedInApi(overrides: Record<string, MockRoute> = {}): MockApi {
  return mockApi({
    'POST /auth/refresh': { body: authResponse() },
    ...accountRoutes(),
    ...designerRoutes().routes,
    ...trackerRoutes().routes,
    ...reviewRoutes(),
    ...overrides,
  });
}

/** The API for a visitor without a session. Logging in (if mocked) leads to `accountRoutes`. */
export function signedOutApi(overrides: Record<string, MockRoute> = {}): MockApi {
  return mockApi({
    ...accountRoutes(),
    'POST /auth/refresh': {
      status: 401,
      body: {
        error: { code: 'UNAUTHENTICATED', message: 'Your session has ended. Log in again.' },
      },
    },
    ...overrides,
  });
}
