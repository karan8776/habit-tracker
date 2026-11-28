import type { AuthResponse, Session, Settings, User } from '@habit/shared';
import { vi } from 'vitest';

export interface MockRequest {
  method: string;
  /** Path after /api/v1, e.g. "/me/settings". */
  path: string;
  body: unknown;
  headers: Headers;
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

/**
 * Replaces `fetch` with a tiny fake API: routes are keyed "METHOD /path" (after /api/v1).
 * Unknown routes answer 404 in the standard error format. Every call is recorded.
 */
export function mockApi(initialRoutes: Record<string, MockRoute> = {}) {
  const routes = { ...initialRoutes };
  const calls: MockRequest[] = [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const href = input instanceof Request ? input.url : input instanceof URL ? input.href : input;
    const url = new URL(href, 'http://localhost');
    const request: MockRequest = {
      method: (init?.method ?? 'GET').toUpperCase(),
      path: url.pathname.replace(/^\/api\/v1/, ''),
      body: typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
      headers: new Headers(init?.headers),
    };
    calls.push(request);

    const route = routes[`${request.method} ${request.path}`];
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
    /** Calls to one route, e.g. `api.callsTo('PATCH /me/settings')`. */
    callsTo(route: string) {
      return calls.filter((call) => `${call.method} ${call.path}` === route);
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
  onboardingDone: false,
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

/** The API as a signed-in user sees it (the refresh cookie is valid). */
export function signedInApi(overrides: Record<string, MockRoute> = {}): MockApi {
  return mockApi({
    'POST /auth/refresh': { body: authResponse() },
    ...accountRoutes(),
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
