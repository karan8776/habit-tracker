import { API_PREFIX, ApiErrorBodySchema, type ErrorDetail } from '@habit/shared';
import { z } from 'zod';

/**
 * Same-origin `/api/v1` by default: the dev server and the production host forward it to the API.
 * Set VITE_API_URL only when the API lives on a different domain.
 */
export const API_BASE_URL = (import.meta.env.VITE_API_URL ?? API_PREFIX).replace(/\/+$/, '');

/** For endpoints that answer `204 No Content`. */
export const NoContentSchema = z.undefined();

/** The server answered with an error (see the standard error format in docs/06-api-and-sync.md). */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: ErrorDetail[] = [],
    readonly requestId?: string,
    /** On 409 VERSION_CONFLICT / ARCHIVED: the record as it is now on the server. */
    readonly current?: unknown,
  ) {
    super(message);
  }
}

/** The request never got an answer: offline, DNS failure, server down. */
export class NetworkError extends Error {
  override readonly name = 'NetworkError';
}

/** The device has no valid session any more (signed out elsewhere, expired): log in again. */
export class AuthRequiredError extends Error {
  override readonly name = 'AuthRequiredError';

  constructor(message = 'Your session has ended. Log in again.') {
    super(message);
  }
}

/** True for failures worth retrying later: no connection, or the server is struggling. */
export function isTransientError(error: unknown): boolean {
  return (
    error instanceof NetworkError ||
    (error instanceof ApiError && (error.status >= 500 || error.status === 429))
  );
}

export interface HttpRequestOptions extends Omit<RequestInit, 'body' | 'headers'> {
  headers?: Record<string, string>;
  /** Sent as JSON. */
  json?: unknown;
  /** Non-2xx statuses that still carry a normal response body (e.g. 503 from /ready). */
  acceptStatuses?: number[];
}

/**
 * One HTTP call to the API, without any authentication logic.
 * Returns the raw Response so the caller can react to its status (e.g. 401 → refresh).
 */
export async function sendRequest(
  path: string,
  { json, headers, acceptStatuses: _accept, ...init }: HttpRequestOptions = {},
): Promise<Response> {
  try {
    return await fetch(`${API_BASE_URL}${path}`, {
      credentials: 'include',
      ...init,
      headers: {
        Accept: 'application/json',
        ...(json !== undefined && { 'Content-Type': 'application/json' }),
        ...headers,
      },
      ...(json !== undefined && { body: JSON.stringify(json) }),
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new NetworkError('Could not reach the server. Check your connection.', { cause });
  }
}

/** Validates a response against a shared Zod schema, or turns an error body into an ApiError. */
export async function parseResponse<TSchema extends z.ZodType>(
  response: Response,
  schema: TSchema,
  acceptStatuses: number[] = [],
): Promise<z.output<TSchema>> {
  const body: unknown =
    response.status === 204 ? undefined : await response.json().catch(() => undefined);

  if (!response.ok && !acceptStatuses.includes(response.status)) {
    const error = ApiErrorBodySchema.safeParse(body);
    if (error.success) {
      const { code, message, details, requestId, current } = error.data.error;
      throw new ApiError(response.status, code, message, details, requestId, current);
    }
    throw new ApiError(response.status, 'UNKNOWN', `Request failed with status ${response.status}`);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Unexpected response from the server');
  }
  return parsed.data;
}
