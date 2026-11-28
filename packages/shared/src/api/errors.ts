import { z } from 'zod';

/**
 * Machine-readable error codes. The HTTP status says what kind of failure it was,
 * and the code says exactly which one. See docs/06-api-and-sync.md §1.
 */
export const ErrorCode = {
  ValidationFailed: 'VALIDATION_FAILED',
  BadRequest: 'BAD_REQUEST',
  Unauthenticated: 'UNAUTHENTICATED',
  /** The access token has expired: refresh it and retry the request once. */
  TokenExpired: 'TOKEN_EXPIRED',
  /** Wrong email or password. The message never says which one. */
  InvalidCredentials: 'INVALID_CREDENTIALS',
  Forbidden: 'FORBIDDEN',
  NotFound: 'NOT_FOUND',
  VersionConflict: 'VERSION_CONFLICT',
  AlreadyExists: 'ALREADY_EXISTS',
  Conflict: 'CONFLICT',
  PayloadTooLarge: 'PAYLOAD_TOO_LARGE',
  RateLimited: 'RATE_LIMITED',
  ServiceUnavailable: 'SERVICE_UNAVAILABLE',
  Internal: 'INTERNAL',
} as const;

export type ErrorCode = (typeof ErrorCode)[keyof typeof ErrorCode];

export const ErrorDetailSchema = z.object({
  /** Dotted path of the invalid field, e.g. `design.easy.twoMinuteVersion`. Empty for the whole body. */
  path: z.string(),
  issue: z.string(),
});

export type ErrorDetail = z.infer<typeof ErrorDetailSchema>;

/** The body of every non-2xx API response. */
export const ApiErrorBodySchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.array(ErrorDetailSchema).optional(),
    requestId: z.string().optional(),
  }),
});

export type ApiErrorBody = z.infer<typeof ApiErrorBodySchema>;
