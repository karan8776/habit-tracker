import { API_PREFIX, ApiErrorBodySchema, type ErrorDetail } from '@habit/shared';
import type { z } from 'zod';

/**
 * Same-origin `/api/v1` by default: the dev server and the production host forward it to the API.
 * Set VITE_API_URL only when the API lives on a different domain.
 */
export const API_BASE_URL = (import.meta.env.VITE_API_URL ?? API_PREFIX).replace(/\/+$/, '');

/** The server answered with an error (see the standard error format in docs/06-api-and-sync.md). */
export class ApiError extends Error {
  override readonly name = 'ApiError';

  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: ErrorDetail[] = [],
    readonly requestId?: string,
  ) {
    super(message);
  }
}

/** The request never got an answer: offline, DNS failure, server down. */
export class NetworkError extends Error {
  override readonly name = 'NetworkError';
}

export interface ApiRequestOptions extends RequestInit {
  /** Non-2xx statuses that still carry a normal response body (e.g. 503 from /ready). */
  acceptStatuses?: number[];
}

/**
 * Calls the API and validates the response against a shared Zod schema, so the UI can trust
 * the data it renders. UI code uses resource hooks built on this, never `fetch` directly.
 */
export async function apiRequest<TSchema extends z.ZodType>(
  path: string,
  schema: TSchema,
  { acceptStatuses = [], headers, ...init }: ApiRequestOptions = {},
): Promise<z.output<TSchema>> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      credentials: 'include',
      ...init,
      headers: { Accept: 'application/json', ...headers },
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new NetworkError('Could not reach the server. Check your connection.', { cause });
  }

  const body: unknown = await response.json().catch(() => undefined);

  if (!response.ok && !acceptStatuses.includes(response.status)) {
    const error = ApiErrorBodySchema.safeParse(body);
    if (error.success) {
      const { code, message, details, requestId } = error.data.error;
      throw new ApiError(response.status, code, message, details, requestId);
    }
    throw new ApiError(response.status, 'UNKNOWN', `Request failed with status ${response.status}`);
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError(response.status, 'INVALID_RESPONSE', 'Unexpected response from the server');
  }
  return parsed.data;
}
