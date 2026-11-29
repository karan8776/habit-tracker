import { useIsFetching } from '@tanstack/react-query';
import type { ComponentType, SVGProps } from 'react';
import { useOnline } from '../api/online';
import { queryKeys } from '../api/query-keys';
import { useOutbox, useOutboxState } from '../api/sync/outbox-context';
import { useDelayedFlag } from '../lib/useDelayedFlag';
import { CheckIcon, CloudOffIcon, SyncIcon, WarningIcon } from './icons';

/** Background refreshes shorter than this don't show "Syncing…". */
const FETCH_INDICATOR_DELAY_MS = 400;

const changes = (count: number) => `${count} ${count === 1 ? 'change' : 'changes'}`;

interface View {
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  tone: string;
  spin?: boolean;
}

function useSyncView(): View {
  const { entries, phase } = useOutboxState();
  const online = useOnline();
  // The API health poll isn't the user's data: leave it out.
  const fetching =
    useIsFetching({ predicate: (query) => query.queryKey[0] !== queryKeys.readiness[0] }) > 0;
  const showFetching = useDelayedFlag(fetching, FETCH_INDICATOR_DELAY_MS);
  const waiting = entries.length;

  if (!online) {
    return {
      label: waiting > 0 ? `Offline · ${changes(waiting)} waiting` : 'Offline',
      Icon: CloudOffIcon,
      tone: 'text-warn',
    };
  }
  if (waiting > 0 && phase === 'signed-out') {
    return { label: `Log in to sync ${changes(waiting)}`, Icon: WarningIcon, tone: 'text-warn' };
  }
  if (waiting > 0 || showFetching) {
    return {
      label: phase === 'retrying' ? `Syncing… ${changes(waiting)} waiting` : 'Syncing…',
      Icon: SyncIcon,
      tone: 'text-ink-muted',
      spin: true,
    };
  }
  return { label: 'Synced', Icon: CheckIcon, tone: 'text-ok' };
}

interface SyncPillProps {
  /**
   * Only the icon, for a crowded top bar (the full status is still its accessible name, and
   * shows as a tooltip).
   */
  compact?: boolean;
}

/**
 * Whether this device is in sync with the server (docs/04-ux-and-navigation.md §2.8), as a small
 * pill in the top bar: ✓ Synced · ⟳ Syncing… · Offline · N changes waiting.
 */
export function SyncPill({ compact = false }: SyncPillProps) {
  const view = useSyncView();
  return (
    <p
      role="status"
      aria-live="polite"
      aria-label={`Sync status: ${view.label}`}
      title={compact ? view.label : undefined}
      className={`inline-flex min-w-0 items-center gap-1.5 rounded-full bg-surface-muted text-xs font-medium whitespace-nowrap ${
        compact ? 'p-1.5' : 'px-2.5 py-1'
      }`}
    >
      <view.Icon
        className={`size-3.5 shrink-0 ${view.tone} ${view.spin ? 'animate-spin motion-reduce:animate-none' : ''}`}
      />
      {!compact && <span className="truncate">{view.label}</span>}
    </p>
  );
}

/** Changes the server refused, with Dismiss. Shown under the screen's title. */
export function SyncProblems() {
  const outbox = useOutbox();
  const { rejected } = useOutboxState();
  if (rejected.length === 0) return null;
  return (
    <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      <span className="inline-flex items-center gap-1.5">
        <WarningIcon className="size-4 shrink-0 text-warn" />
        {rejected.length === 1
          ? `${rejected[0]!.label} couldn’t be saved: ${rejected[0]!.message}`
          : `${changes(rejected.length)} couldn’t be saved.`}
      </span>
      <button
        type="button"
        onClick={() => outbox.dismissRejected()}
        className="press rounded-md px-2 py-1 font-medium text-brand hover:bg-brand-soft"
      >
        Dismiss
      </button>
    </div>
  );
}
