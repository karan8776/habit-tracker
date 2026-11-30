import { ErrorCode } from '@habit/shared';
import { ApiError, NetworkError } from '../../api/client';

/** A friendly message for a failed log in or sign up. Never reveals whether an email exists. */
export function authErrorMessage(
  error: unknown,
  action: 'log-in' | 'sign-up' | 'reset-password',
): string {
  if (error instanceof NetworkError) {
    const what = {
      'log-in': 'Logging in',
      'sign-up': 'Signing up',
      'reset-password': 'Resetting a password',
    };
    return `Can’t reach the server. ${what[action]} needs a connection.`;
  }
  if (error instanceof ApiError) {
    switch (error.code) {
      case ErrorCode.InvalidCredentials:
        return 'Email or password is incorrect.';
      case ErrorCode.RateLimited:
        return 'Too many attempts. Wait a minute, then try again.';
      case ErrorCode.AlreadyExists:
        return 'An account with this email already exists.';
    }
    if (error.status < 500) return error.message;
  }
  return 'Something went wrong. Please try again.';
}
