import type { MouseEvent, ReactNode } from 'react';
import { useKeyboardInset } from '../lib/useKeyboardInset';
import { FlowContext } from './flow-context';
import { CloseIcon } from './icons';
import { Link } from './Link';
import { SyncPill, SyncProblems } from './SyncStatus';

interface FlowLayoutProps {
  /** The task, as the page's h1: "New habit", "What got in the way?". */
  title: string;
  /** Where × goes: the screen the flow belongs to (a draft, where there is one, is kept). */
  closeTo: string;
  /**
   * × was pressed: `event.preventDefault()` stays on the flow, to ask first (the Designer asks
   * before leaving a draft). Otherwise × goes to `closeTo`.
   */
  onClose?: (event: MouseEvent<HTMLAnchorElement>) => void;
  /** This device's sync status in the top bar, and changes that couldn't be saved. */
  sync?: boolean;
  children: ReactNode;
}

/**
 * A focused task, full screen (docs/08-mobile-app-experience.md §4.6): no tab bar (the route is a
 * `flow`, see app/navigation.ts), a top bar with × and the title, and the screen's ActionBar
 * pinned to the bottom, above the on-screen keyboard. Used by the Designer, the new-identity form
 * and the slip-up page. On laptops the sidebar stays.
 */
export function FlowLayout({ title, closeTo, onClose, sync = false, children }: FlowLayoutProps) {
  useKeyboardInset();
  return (
    <FlowContext value={true}>
      <title>{`${title} · Habit Tracker`}</title>
      <div className="sticky top-0 z-20 -mx-4 border-b border-line bg-canvas/85 px-4 pt-[env(safe-area-inset-top)] backdrop-blur-xl select-none md:-mx-8 md:px-8">
        <div className="relative flex h-11 items-center justify-between gap-2">
          <Link
            to={closeTo}
            aria-label="Close"
            onClick={onClose}
            className="press -ml-2.5 grid size-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            <CloseIcon className="size-5" />
          </Link>
          <h1 className="absolute left-1/2 max-w-[calc(100%-7rem)] -translate-x-1/2 truncate text-headline">
            {title}
          </h1>
          {sync && <SyncPill compact />}
        </div>
      </div>
      {/* Room at the end, so the last of the content can scroll clear of the ActionBar. */}
      <div className="space-y-6 pt-5 pb-[calc(5rem+env(safe-area-inset-bottom))]">
        {sync && <SyncProblems />}
        {children}
      </div>
    </FlowContext>
  );
}
