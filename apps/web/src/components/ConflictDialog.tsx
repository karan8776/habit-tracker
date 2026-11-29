import { AnimatePresence } from 'motion/react';
import { useOutbox, useOutboxState } from '../api/sync/outbox-context';
import { ActionBar } from './ActionBar';
import { Button } from './Button';
import { Sheet } from './Sheet';

/**
 * "This habit was updated on another device." (docs/04-ux-and-navigation.md §2.8)
 * Shown wherever the user is when an edit conflicts with a change saved on another device, so
 * nothing is overwritten silently. One conflict at a time. A sheet that needs an answer: there's
 * no ×, and Escape, the backdrop and dragging don't close it.
 */
export function ConflictDialog() {
  const outbox = useOutbox();
  const { conflicts } = useOutboxState();
  const conflict = conflicts[0];

  const resolve = (id: string, choice: 'latest' | 'mine') => {
    outbox
      .resolveConflict(id, choice)
      .catch((error: unknown) => console.warn('Could not resolve the conflict', error));
  };

  return (
    <AnimatePresence>
      {conflict && (
        <Sheet
          key={conflict.id}
          role="alertdialog"
          title="Updated on another device"
          description={
            <div className="space-y-2">
              <p>{conflict.label} was changed on another device while you were editing it here.</p>
              <p>
                Use the latest version, or keep your changes and apply them on top of it?
                {conflicts.length > 1 && ` (${conflicts.length - 1} more after this one.)`}
              </p>
            </div>
          }
        >
          <ActionBar>
            {/* The safe choice gets the focus: nothing is overwritten by pressing Enter. */}
            <Button variant="secondary" autoFocus onClick={() => resolve(conflict.id, 'latest')}>
              Use the latest version
            </Button>
            <Button onClick={() => resolve(conflict.id, 'mine')}>Keep my changes</Button>
          </ActionBar>
        </Sheet>
      )}
    </AnimatePresence>
  );
}
