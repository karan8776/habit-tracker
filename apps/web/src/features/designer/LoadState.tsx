import type { ReactNode } from 'react';
import { Notice } from '../../components/Notice';
import { serverErrorMessage } from '../settings/form-errors';

/**
 * What a screen shows before its data is there: "Loading…", or an error with Try again.
 * Cached data (also offline) is shown at once, so this only appears on a first load.
 */
export function LoadState({
  error,
  onRetry,
  children = 'Loading…',
}: {
  error?: unknown;
  onRetry?: () => void;
  children?: ReactNode;
}) {
  if (error) {
    return (
      <Notice tone="error">
        Couldn’t load your habits. {serverErrorMessage(error)}{' '}
        {onRetry && (
          <button
            type="button"
            onClick={onRetry}
            className="press font-medium text-brand underline underline-offset-4"
          >
            Try again
          </button>
        )}
      </Notice>
    );
  }
  return (
    <p role="status" className="text-sm text-ink-muted">
      {children}
    </p>
  );
}
