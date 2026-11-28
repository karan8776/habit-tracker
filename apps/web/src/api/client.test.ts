import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { authResponse, mockApi } from '../test/mock-api';
import { onSessionEnded, rememberedAccount, startSession } from './auth-session';
import { ApiError, apiRequest, AuthRequiredError, NetworkError } from './client';

const Schema = z.object({ status: z.literal('ok') });

const expired401 = {
  status: 401,
  body: { error: { code: 'TOKEN_EXPIRED', message: 'Your access token has expired.' } },
};
const ended401 = {
  status: 401,
  body: { error: { code: 'UNAUTHENTICATED', message: 'Your session has ended.' } },
};

describe('apiRequest (public endpoints)', () => {
  it('calls the same-origin API prefix with credentials and returns the validated body', async () => {
    const api = mockApi({ 'GET /health': { body: { status: 'ok' } } });
    await expect(apiRequest('/health', Schema, { auth: false })).resolves.toEqual({ status: 'ok' });
    expect(api.fetchMock).toHaveBeenCalledWith(
      '/api/v1/health',
      expect.objectContaining({ credentials: 'include' }),
    );
    expect(api.calls[0]!.headers.has('Authorization')).toBe(false);
  });

  it('turns the standard error body into an ApiError', async () => {
    mockApi({
      'POST /habits': {
        status: 400,
        body: {
          error: {
            code: 'VALIDATION_FAILED',
            message: 'Name is required',
            details: [{ path: 'name', issue: 'Name is required' }],
            requestId: 'req-1',
          },
        },
      },
    });
    const error = await apiRequest('/habits', Schema, { auth: false, method: 'POST' }).catch(
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: 'Name is required',
      details: [{ path: 'name', issue: 'Name is required' }],
      requestId: 'req-1',
    });
  });

  it('sends JSON bodies', async () => {
    const api = mockApi({ 'POST /echo': { body: { status: 'ok' } } });
    await apiRequest('/echo', Schema, { auth: false, method: 'POST', json: { a: 1 } });
    expect(api.calls[0]).toMatchObject({ body: { a: 1 } });
    expect(api.calls[0]!.headers.get('Content-Type')).toBe('application/json');
  });

  it('accepts listed non-2xx statuses that carry a normal body', async () => {
    mockApi({ 'GET /ready': { status: 503, body: { status: 'ok' } } });
    await expect(
      apiRequest('/ready', Schema, { auth: false, acceptStatuses: [503] }),
    ).resolves.toEqual({ status: 'ok' });
  });

  it('rejects responses that do not match the schema', async () => {
    mockApi({ 'GET /health': { body: { status: 'weird' } } });
    await expect(apiRequest('/health', Schema, { auth: false })).rejects.toMatchObject({
      code: 'INVALID_RESPONSE',
    });
  });

  it('reports a NetworkError when the server cannot be reached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );
    await expect(apiRequest('/health', Schema, { auth: false })).rejects.toBeInstanceOf(
      NetworkError,
    );
  });
});

describe('apiRequest (authenticated)', () => {
  it('gets an access token with the refresh cookie first, and sends it as a Bearer token', async () => {
    const api = mockApi({
      'POST /auth/refresh': { body: authResponse(undefined, 'fresh') },
      'GET /me/thing': { body: { status: 'ok' } },
    });
    await expect(apiRequest('/me/thing', Schema)).resolves.toEqual({ status: 'ok' });
    expect(api.callsTo('GET /me/thing')[0]!.headers.get('Authorization')).toBe('Bearer fresh');
    expect(rememberedAccount()).toMatchObject({ email: 'karan@example.com' });
  });

  it('reuses a valid token without refreshing', async () => {
    startSession(authResponse(undefined, 'kept'));
    const api = mockApi({ 'GET /me/thing': { body: { status: 'ok' } } });
    await apiRequest('/me/thing', Schema);
    expect(api.callsTo('POST /auth/refresh')).toHaveLength(0);
    expect(api.calls[0]!.headers.get('Authorization')).toBe('Bearer kept');
  });

  it('on 401 refreshes once and retries the request once', async () => {
    startSession(authResponse(undefined, 'old'));
    const api = mockApi({
      'POST /auth/refresh': { body: authResponse(undefined, 'new') },
      'GET /me/thing': ({ headers }) =>
        headers.get('Authorization') === 'Bearer new' ? { body: { status: 'ok' } } : expired401,
    });
    await expect(apiRequest('/me/thing', Schema)).resolves.toEqual({ status: 'ok' });
    expect(api.callsTo('GET /me/thing')).toHaveLength(2);
    expect(api.callsTo('POST /auth/refresh')).toHaveLength(1);
  });

  it('shares one refresh between concurrent requests', async () => {
    startSession(authResponse(undefined, 'old'));
    const api = mockApi({
      'POST /auth/refresh': async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        return { body: authResponse(undefined, 'new') };
      },
      'GET /me/a': ({ headers }) =>
        headers.get('Authorization') === 'Bearer new' ? { body: { status: 'ok' } } : expired401,
      'GET /me/b': ({ headers }) =>
        headers.get('Authorization') === 'Bearer new' ? { body: { status: 'ok' } } : expired401,
    });
    await Promise.all([apiRequest('/me/a', Schema), apiRequest('/me/b', Schema)]);
    expect(api.callsTo('POST /auth/refresh')).toHaveLength(1);
  });

  it('ends the session when the refresh cookie is refused', async () => {
    const ended = vi.fn();
    const stop = onSessionEnded(ended);
    mockApi({ 'POST /auth/refresh': ended401 });

    await expect(apiRequest('/me/thing', Schema)).rejects.toBeInstanceOf(AuthRequiredError);
    expect(ended).toHaveBeenCalledOnce();
    stop();
  });

  it('ends the session when the retried request is still refused (device signed out)', async () => {
    const ended = vi.fn();
    const stop = onSessionEnded(ended);
    startSession(authResponse(undefined, 'old'));
    const api = mockApi({
      'POST /auth/refresh': { body: authResponse(undefined, 'new') },
      'GET /me/thing': ended401,
    });

    await expect(apiRequest('/me/thing', Schema)).rejects.toBeInstanceOf(AuthRequiredError);
    expect(api.callsTo('GET /me/thing')).toHaveLength(2); // retried once, not more
    expect(ended).toHaveBeenCalledOnce();
    stop();
  });

  it('keeps the session when offline: refreshing fails with a NetworkError', async () => {
    const ended = vi.fn();
    const stop = onSessionEnded(ended);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );

    await expect(apiRequest('/me/thing', Schema)).rejects.toBeInstanceOf(NetworkError);
    expect(ended).not.toHaveBeenCalled();
    stop();
  });
});
