import { useId } from 'react';
import { useOutbox, useOutboxState } from '../api/sync/outbox-context';
import { Button } from './Button';

/**
 * "This habit was updated on another device." (docs/04-ux-and-navigation.md §2.8)
 * Shown wherever the user is when an edit conflicts with a change saved on another device, so
 * nothing is overwritten silently. One conflict at a time.
 */
export function ConflictDialog() {
  const outbox = useOutbox();
  const { conflicts } = useOutboxState();
  const titleId = useId();
  const descriptionId = useId();
  const conflict = conflicts[0];
  if (!conflict) return null;

  const resolve = (choice: 'latest' | 'mine') => {
    outbox
      .resolveConflict(conflict.id, choice)
      .catch((error: unknown) => console.warn('Could not resolve the conflict', error));
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink/40 p-4 sm:items-center">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descriptionId}
        className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 shadow-xl md:p-6"
      >
        <h2 id={titleId} className="text-lg font-semibold">
          Updated on another device
        </h2>
        <div id={descriptionId} className="mt-2 space-y-2 text-sm text-ink-muted">
          <p>{conflict.label} was changed on another device while you were editing it here.</p>
          <p>
            Use the latest version, or keep your changes and apply them on top of it?
            {conflicts.length > 1 && ` (${conflicts.length - 1} more after this one.)`}
          </p>
        </div>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          {/* The safe choice gets the focus: nothing is overwritten by pressing Enter. */}
          <Button variant="secondary" autoFocus onClick={() => resolve('latest')}>
            Use the latest version
          </Button>
          <Button onClick={() => resolve('mine')}>Keep my changes</Button>
        </div>
      </div>
    </div>
  );
}
