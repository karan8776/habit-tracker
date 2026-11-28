import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ApiError, apiRequest, NetworkError } from './client';

const Schema = z.object({ status: z.literal('ok') });

function stubFetch(impl: typeof fetch) {
  const mock = vi.fn(impl);
  vi.stubGlobal('fetch', mock);
  return mock;
}

const json = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
  );

describe('apiRequest', () => {
  it('calls the same-origin API prefix and returns the validated body', async () => {
    const fetchMock = stubFetch(() => json({ status: 'ok' }));
    await expect(apiRequest('/health', Schema)).resolves.toEqual({ status: 'ok' });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/health',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('turns the standard error body into an ApiError', async () => {
    stubFetch(() =>
      json(
        {
          error: {
            code: 'VALIDATION_FAILED',
            message: 'Name is required',
            details: [{ path: 'name', issue: 'Name is required' }],
            requestId: 'req-1',
          },
        },
        400,
      ),
    );
    const error = await apiRequest('/habits', Schema).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: 'VALIDATION_FAILED',
      message: 'Name is required',
      details: [{ path: 'name', issue: 'Name is required' }],
      requestId: 'req-1',
    });
  });

  it('accepts listed non-2xx statuses that carry a normal body', async () => {
    stubFetch(() => json({ status: 'ok' }, 503));
    await expect(apiRequest('/ready', Schema, { acceptStatuses: [503] })).resolves.toEqual({
      status: 'ok',
    });
  });

  it('rejects responses that do not match the schema', async () => {
    stubFetch(() => json({ status: 'weird' }));
    await expect(apiRequest('/health', Schema)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
  });

  it('reports a NetworkError when the server cannot be reached', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    await expect(apiRequest('/health', Schema)).rejects.toBeInstanceOf(NetworkError);
  });
});
