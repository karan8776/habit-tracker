import type { Habit, Identity, IdentityWeekVotes, ReviewPreview } from '@habit/shared';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';
import { Notice } from '../../components/Notice';

interface ScoreboardProps {
  preview: ReviewPreview;
  habits: readonly Habit[];
  identities: readonly Identity[];
}

/**
 * Step 1 (§3): due / done / minimum / skipped / missed, consistency and recoveries per habit,
 * compared with last week, plus the week's identity votes. Read-only — the numbers are exactly
 * the Tracker's own (`buildWeekSnapshot` reuses `trackingPeriods()`), so they can never disagree.
 */
export function Scoreboard({ preview, habits, identities }: ScoreboardProps) {
  return (
    <div className="flex flex-col gap-4">
      {preview.inProgress && (
        <Notice tone="info">This week isn’t over yet — the numbers are up to today.</Notice>
      )}

      {preview.habitStats.length === 0 ? (
        <p className="text-sm text-ink-muted">No habits were tracked this week.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {preview.habitStats.map((stats) => {
            const habit = habits.find((h) => h.id === stats.habitId);
            const change = preview.comparison.find(
              (c) => c.habitId === stats.habitId,
            )?.consistencyChange;
            const colors = habit ? HABIT_COLOR_CLASSES[habit.color] : undefined;
            return (
              <li
                key={stats.habitId}
                className="flex items-center gap-3 rounded-card border border-line p-3"
              >
                <span
                  aria-hidden="true"
                  className={`grid size-9 shrink-0 place-items-center rounded-full text-base ${colors?.soft ?? 'bg-surface-muted'}`}
                >
                  {habit?.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{habit?.name ?? stats.habitName}</p>
                  <p className="text-sm text-ink-muted">
                    {stats.done} done · {stats.minimum} min · {stats.skipped} skipped ·{' '}
                    {stats.missed} missed
                    {stats.recoveries > 0 && ` · ${stats.recoveries} recovered`}
                  </p>
                </div>
                <div className="text-right text-sm">
                  <p className="font-semibold tabular-nums">
                    {Math.round(stats.consistency * 100)}%
                  </p>
                  {change != null && change !== 0 && (
                    <p className={change > 0 ? 'text-ok' : 'text-warn'}>
                      {change > 0 ? '↑' : '↓'}
                      {Math.abs(Math.round(change * 100))}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <IdentityVotes identityVotes={preview.identityVotes} identities={identities} />
    </div>
  );
}

/** The week's votes per identity (§3 step 1 and step 5). Nothing shown with no votes cast. */
export function IdentityVotes({
  identityVotes,
  identities,
}: {
  identityVotes: readonly IdentityWeekVotes[];
  identities: readonly Identity[];
}) {
  const totalVotes = identityVotes.reduce((sum, v) => sum + v.votes, 0);
  if (totalVotes === 0) return null;
  return (
    <section aria-label="Identity votes" className="rounded-xl bg-surface-muted p-4">
      <h3 className="mb-2 text-sm font-semibold">
        {totalVotes} vote{totalVotes === 1 ? '' : 's'} this week
      </h3>
      <ul className="flex flex-col gap-1 text-sm">
        {identityVotes
          .filter((v) => v.votes > 0)
          .map((v) => {
            const identity = identities.find((i) => i.id === v.identityId);
            return (
              <li key={v.identityId} className="flex justify-between gap-3">
                <span className="min-w-0 truncate text-ink-muted">
                  {identity?.statement ?? 'An identity'}
                </span>
                <span className="font-medium tabular-nums">{v.votes}</span>
              </li>
            );
          })}
      </ul>
    </section>
  );
}
