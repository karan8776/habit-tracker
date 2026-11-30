import { type SyncNowResult, useSyncNow } from '../api/sync/outbox-context';
import { usePullToRefresh } from '../lib/usePullToRefresh';
import { CheckIcon, CloudOffIcon, SyncIcon, WarningIcon } from './icons';
import { PullIndicator, type PullResult } from './PullIndicator';

/** What pull to refresh says once it's done. */
const PULL_RESULTS: Record<SyncNowResult, PullResult> = {
  synced: { label: 'Synced', Icon: CheckIcon, tone: 'text-ok' },
  offline: {
    label: 'Offline: showing what’s on this device',
    Icon: CloudOffIcon,
    tone: 'text-warn',
  },
  failed: { label: 'Not synced yet: trying again soon', Icon: WarningIcon, tone: 'text-warn' },
};

/**
 * Pull to refresh for a tab's first screen (Today, Habits): pulled down at the top of the page,
 * it sends the queued changes and refetches what's on screen (`useSyncNow`), then says how it
 * went. Render it once, after the screen's `ScreenHeader`.
 */
export function SyncPullToRefresh() {
  const pull = usePullToRefresh(useSyncNow());
  return (
    <PullIndicator {...pull} result={pull.result && PULL_RESULTS[pull.result]} Icon={SyncIcon} />
  );
}
