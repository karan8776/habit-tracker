import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ErrorCode } from '@habit/shared';

/**
 * Login failure. The same message for an unknown email and a wrong password,
 * so the API never reveals which emails have accounts.
 */
export const invalidCredentials = () =>
  new UnauthorizedException({
    code: ErrorCode.InvalidCredentials,
    message: 'Email or password is incorrect.',
  });

/**
 * The password typed to confirm a sensitive action (change email or password, delete the account)
 * is wrong. 403, not 401: the caller IS signed in, and a 401 would make clients refresh and retry.
 */
export const incorrectPassword = (path: string) =>
  new ForbiddenException({
    code: ErrorCode.InvalidCredentials,
    message: 'That password is incorrect.',
    details: [{ path, issue: 'Incorrect password' }],
  });

/** The refresh cookie is missing, expired, revoked or was reused: the device must log in again. */
export const sessionEnded = () =>
  new UnauthorizedException({
    code: ErrorCode.Unauthenticated,
    message: 'Your session has ended. Log in again.',
  });
