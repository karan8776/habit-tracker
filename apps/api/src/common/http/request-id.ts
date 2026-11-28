import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { REQUEST_ID_HEADER } from '@habit/shared';

/** Accept a caller's request ID only if it looks safe to log and echo back. */
const SAFE_REQUEST_ID = /^[\w.-]{1,128}$/;

/**
 * Gives every request an ID (reusing a valid incoming `x-request-id`, e.g. from a load balancer),
 * returns it in the response header, and pino attaches it to every log line for that request.
 */
export function genRequestId(req: IncomingMessage, res: ServerResponse): string {
  const incoming = req.headers[REQUEST_ID_HEADER];
  const id =
    typeof incoming === 'string' && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader(REQUEST_ID_HEADER, id);
  return id;
}
