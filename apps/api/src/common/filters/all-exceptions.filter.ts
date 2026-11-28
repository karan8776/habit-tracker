import { type ArgumentsHost, Catch, type ExceptionFilter, Logger } from '@nestjs/common';
import type { Request, Response } from 'express';
import { toErrorResponse } from './error-response.js';

/**
 * Global filter: every error leaves the API in the same JSON shape,
 * with the request ID so a user-reported error can be found in the logs.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request & { id?: unknown }>();
    const response = http.getResponse<Response>();

    const { status, body } = toErrorResponse(exception);
    // pino-http sets request.id from genRequestId (always a string here).
    if (typeof request.id === 'string') body.error.requestId = request.id;

    if (status >= 500) {
      this.logger.error(
        { err: exception, requestId: body.error.requestId },
        `Unhandled error on ${request.method} ${request.url}`,
      );
    }

    response.status(status).json(body);
  }
}
