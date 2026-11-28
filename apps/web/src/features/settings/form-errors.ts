import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError, NetworkError } from '../../api/client';

/** A readable message for a failed online-only action. */
export function serverErrorMessage(error: unknown): string {
  if (error instanceof NetworkError) return 'Can’t reach the server. Try again when you’re online.';
  if (error instanceof ApiError && error.status < 500) return error.message;
  return 'Something went wrong. Please try again.';
}

/**
 * Puts the API's field errors (`details[].path`, e.g. "currentPassword") on the matching form
 * fields. Returns false if none matched, so the caller shows a general message instead.
 */
export function applyFieldErrors<T extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): boolean {
  if (!(error instanceof ApiError)) return false;
  let matched = false;
  for (const detail of error.details) {
    const field = fields.find((name) => name === detail.path);
    if (field) {
      setError(field, { message: error.details.length === 1 ? error.message : detail.issue });
      matched = true;
    }
  }
  return matched;
}
