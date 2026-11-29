import type { Consistency, HabitStats } from '@habit/shared';
import type { ReactNode } from 'react';

const percent = (rate: number | null) => (rate === null ? '–' : `${Math.round(rate * 100)}%`);
const units = (count: number, unit: 'day' | 'week') => `${count} ${unit}${count === 1 ? '' : 's'}`;

function split({ full, minimum, due }: Consistency): string {
  if (due === 0) return 'Nothing due yet';
  return `${full} full · ${minimum} minimum`;
}

/**
 * The habit's numbers (docs/modules/02-tracker.md §3.4). Consistency and recovery come first:
 * they're the headline metrics, so one bad day never feels like starting over (Goodhart's Law).
 */
export function StatsGrid({ stats, identity }: { stats: HabitStats; identity?: string }) {
  const { consistency, recovery } = stats;
  return (
    <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
      <Stat
        label="Consistency, 30 days"
        value={percent(consistency.last30.rate)}
        detail={
          <>
            {split(consistency.last30)}
            <br />7 days {percent(consistency.last7.rate)} · All time{' '}
            {percent(consistency.allTime.rate)}
          </>
        }
      />
      <Stat
        label="Recovery rate"
        value={percent(recovery.rate)}
        detail={
          recovery.misses === 0
            ? 'No misses to bounce back from'
            : `${recovery.recoveries} of ${recovery.misses} misses followed by a completion`
        }
      />
      <Stat
        label="Votes"
        value={String(stats.votes)}
        detail={identity ? `for ${identity}` : 'Every completion counts'}
      />
      <Stat label="Current streak" value={units(stats.currentStreak, stats.streakUnit)} />
      <Stat label="Best streak" value={units(stats.bestStreak, stats.streakUnit)} />
    </dl>
  );
}

function Stat({ label, value, detail }: { label: string; value: string; detail?: ReactNode }) {
  return (
    <div className="rounded-xl border border-line p-3">
      <dt className="text-xs font-medium text-ink-muted">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold">{value}</dd>
      {detail && <dd className="mt-1 text-xs text-ink-muted">{detail}</dd>}
    </div>
  );
}
