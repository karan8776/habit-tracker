import { HttpException, HttpStatus } from '@nestjs/common';
import { type ApiErrorBody, ErrorCode, ErrorDetailSchema } from '@habit/shared';
import { z } from 'zod';
import { Prisma } from '../../generated/prisma/client.js';

export interface ErrorResponse {
  status: number;
  body: ApiErrorBody;
}

const CODE_BY_STATUS: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: ErrorCode.BadRequest,
  [HttpStatus.UNAUTHORIZED]: ErrorCode.Unauthenticated,
  [HttpStatus.FORBIDDEN]: ErrorCode.Forbidden,
  [HttpStatus.NOT_FOUND]: ErrorCode.NotFound,
  [HttpStatus.CONFLICT]: ErrorCode.Conflict,
  [HttpStatus.PAYLOAD_TOO_LARGE]: ErrorCode.PayloadTooLarge,
  [HttpStatus.PRECONDITION_REQUIRED]: ErrorCode.PreconditionRequired,
  [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.RateLimited,
  [HttpStatus.SERVICE_UNAVAILABLE]: ErrorCode.ServiceUnavailable,
};

/**
 * Shape services may pass to HttpExceptions: `new ConflictException({ code, message })`.
 * A 409 may carry `current`: the record as it is now, so the client can resolve the conflict.
 */
const HttpExceptionPayloadSchema = z.looseObject({
  code: z.string().optional(),
  message: z.union([z.string(), z.array(z.string())]).optional(),
  details: z.array(ErrorDetailSchema).optional(),
  current: z.unknown().optional(),
});

function codeForStatus(status: number): ErrorCode {
  return CODE_BY_STATUS[status] ?? (status >= 500 ? ErrorCode.Internal : ErrorCode.BadRequest);
}

function fromHttpException(exception: HttpException): ErrorResponse {
  const status = exception.getStatus();
  const response = exception.getResponse();
  const payload =
    typeof response === 'string'
      ? { message: response }
      : HttpExceptionPayloadSchema.safeParse(response).data;

  const message = Array.isArray(payload?.message)
    ? payload.message.join('; ')
    : (payload?.message ?? exception.message);

  return {
    status,
    body: {
      error: {
        code: payload?.code ?? codeForStatus(status),
        // Never echo internal details for server errors.
        message: status >= 500 ? 'Something went wrong. Please try again.' : message,
        ...(payload?.details && { details: payload.details }),
        ...(status === (HttpStatus.CONFLICT as number) &&
          payload?.current !== undefined && { current: payload.current }),
      },
    },
  };
}

function fromPrismaError(error: Prisma.PrismaClientKnownRequestError): ErrorResponse | undefined {
  switch (error.code) {
    case 'P2002': // unique constraint violated
      return {
        status: HttpStatus.CONFLICT,
        body: { error: { code: ErrorCode.AlreadyExists, message: 'This record already exists.' } },
      };
    case 'P2025': // record required by the operation was not found
      return {
        status: HttpStatus.NOT_FOUND,
        body: { error: { code: ErrorCode.NotFound, message: 'The record was not found.' } },
      };
    default:
      return undefined;
  }
}

/**
 * Maps anything thrown while handling a request to the standard API error format
 * (docs/06-api-and-sync.md §1). Pure function, so every mapping is unit-tested.
 */
export function toErrorResponse(exception: unknown): ErrorResponse {
  if (exception instanceof HttpException) return fromHttpException(exception);

  if (exception instanceof Prisma.PrismaClientKnownRequestError) {
    const mapped = fromPrismaError(exception);
    if (mapped) return mapped;
  }

  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    body: {
      error: { code: ErrorCode.Internal, message: 'Something went wrong. Please try again.' },
    },
  };
}
