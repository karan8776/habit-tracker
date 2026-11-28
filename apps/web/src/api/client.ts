import type { z } from 'zod';
import { currentAccessToken, endSession, refreshSession } from './auth-session';
import { AuthRequiredError, type HttpRequestOptions, parseResponse, sendRequest } from './http';

export {
  API_BASE_URL,
  ApiError,
  AuthRequiredError,
  isTransientError,
  NetworkError,
  NoContentSchema,
} from './http';

export interface ApiRequestOptions extends HttpRequestOptions {
  /**
   * Send the access token (default). On `401` the token is refreshed and the call retried once.
   * Set to false for public endpoints (health, login, register).
   */
  auth?: boolean;
}

/**
 * Calls the API and validates the response against a shared Zod schema, so the UI can trust
 * the data it renders. UI code uses resource hooks built on this, never `fetch` directly.
 *
 * @throws ApiError the server answered with an error
 * @throws NetworkError no answer (offline)
 * @throws AuthRequiredError the session is over: the app shows Log in
 */
export async function apiRequest<TSchema extends z.ZodType>(
  path: string,
  schema: TSchema,
  { auth = true, acceptStatuses = [], ...options }: ApiRequestOptions = {},
): Promise<z.output<TSchema>> {
  if (!auth) return parseResponse(await sendRequest(path, options), schema, acceptStatuses);

  const token = currentAccessToken() ?? (await refreshSession()).accessToken;
  let response = await sendRequest(path, withBearer(options, token));

  if (response.status === 401) {
    // Another request may already have refreshed the token while this one was in flight.
    const latest = currentAccessToken();
    const retryToken = latest && latest !== token ? latest : (await refreshSession()).accessToken;
    response = await sendRequest(path, withBearer(options, retryToken));
    if (response.status === 401) {
      endSession();
      throw new AuthRequiredError();
    }
  }

  return parseResponse(response, schema, acceptStatuses);
}

function withBearer(options: HttpRequestOptions, token: string): HttpRequestOptions {
  return { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } };
}
