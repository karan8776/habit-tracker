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

/**
 * Whether this device is in sync with the server (docs/04-ux-and-navigation.md §2.8):
 * ✓ Synced · ⟳ Syncing… · Offline · N changes waiting. Rejected changes are listed below it.
 */
export function SyncStatus() {
  const outbox = useOutbox();
  const { entries, phase, rejected } = useOutboxState();
  const online = useOnline();
  // The API health poll isn't the user's data: leave it out.
  const fetching =
    useIsFetching({ predicate: (query) => query.queryKey[0] !== queryKeys.readiness[0] }) > 0;
  const showFetching = useDelayedFlag(fetching, FETCH_INDICATOR_DELAY_MS);
  const waiting = entries.length;

  let view: View;
  if (!online) {
    view = {
      label: waiting > 0 ? `Offline · ${changes(waiting)} waiting` : 'Offline',
      Icon: CloudOffIcon,
      tone: 'text-warn',
    };
  } else if (waiting > 0 && phase === 'signed-out') {
    view = { label: `Log in to sync ${changes(waiting)}`, Icon: WarningIcon, tone: 'text-warn' };
  } else if (waiting > 0 || showFetching) {
    view = {
      label: phase === 'retrying' ? `Syncing… ${changes(waiting)} waiting` : 'Syncing…',
      Icon: SyncIcon,
      tone: 'text-ink-muted',
      spin: true,
    };
  } else {
    view = { label: 'Synced', Icon: CheckIcon, tone: 'text-ok' };
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <p
        role="status"
        aria-live="polite"
        aria-label={`Sync status: ${view.label}`}
        className="inline-flex items-center gap-1.5 text-sm font-medium"
      >
        <view.Icon
          className={`size-4 shrink-0 ${view.tone} ${view.spin ? 'animate-spin motion-reduce:animate-none' : ''}`}
        />
        <span>{view.label}</span>
      </p>
      {rejected.length > 0 && (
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
      )}
    </div>
  );
}
