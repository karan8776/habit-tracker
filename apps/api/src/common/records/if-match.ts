import {
  BadRequestException,
  createParamDecorator,
  type ExecutionContext,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { ErrorCode } from '@habit/shared';
import type { Request } from 'express';

/**
 * The record version a client based its edit on, from `If-Match: <version>`
 * (docs/06-api-and-sync.md §1, "Concurrency"). `3`, `"3"` and `W/"3"` are all accepted.
 *
 * @throws 428 PRECONDITION_REQUIRED when the header is missing, 400 when it isn't a version
 */
export function parseIfMatch(header: string | string[] | undefined): number {
  const value = Array.isArray(header) ? header[0] : header;
  if (value === undefined || value.trim() === '') {
    throw new HttpException(
      {
        code: ErrorCode.PreconditionRequired,
        message:
          'Send If-Match with the version you edited, so changes from another device aren’t overwritten.',
      },
      HttpStatus.PRECONDITION_REQUIRED,
    );
  }
  const match = /^\s*(?:W\/)?(?:"(\d{1,9})"|(\d{1,9}))\s*$/.exec(value);
  const version = match ? Number(match[1] ?? match[2]) : Number.NaN;
  if (!Number.isInteger(version) || version < 1) {
    throw new BadRequestException({
      code: ErrorCode.ValidationFailed,
      message: 'If-Match must be the record’s version, e.g. If-Match: 3',
      details: [{ path: 'If-Match', issue: 'Expected a version number' }],
    });
  }
  return version;
}

/**
 * Controller parameter: the `If-Match` version of an edit.
 *
 * @example
 *   @Patch(':id')
 *   update(@IfMatchVersion() version: number, …) { … }
 */
export const IfMatchVersion = createParamDecorator(
  (_data: unknown, context: ExecutionContext): number =>
    parseIfMatch(context.switchToHttp().getRequest<Request>().headers['if-match']),
);
