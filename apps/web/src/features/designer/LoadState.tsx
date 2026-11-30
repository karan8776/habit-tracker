import { Notice } from '../../components/Notice';
import { SkeletonCards } from '../../components/Skeleton';
import { serverErrorMessage } from '../settings/form-errors';

/**
 * What a screen shows before its data is there: a skeleton in the shape of the list (no "Loading…" text), or an error with Try again.
 * Cached data (also offline) is shown at once, so this only appears on a first load.
 */
export function LoadState({
  error,
  onRetry,
  rows = 3,
}: {
  error?: unknown;
  onRetry?: () => void;
  /** How many placeholder cards to show. */
  rows?: number;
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
    <div role="status" aria-label="Loading">
      <SkeletonCards count={rows} />
    </div>
  );
}
