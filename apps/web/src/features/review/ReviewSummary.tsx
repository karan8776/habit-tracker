import {
  type Habit,
  type HabitWeekStats,
  type IdentityWeekVotes,
  LAW_TITLES,
  type Reflection,
  type ReviewDecision,
  type WeekRating,
} from '@habit/shared';
import type { ReactNode } from 'react';
import { DECISION_LABELS, ENJOYMENT_LABELS } from './review-text';

interface ReviewSummaryProps {
  habitStats: readonly HabitWeekStats[];
  identityVotes: readonly IdentityWeekVotes[];
  reflection: Reflection;
  decisions: readonly ReviewDecision[];
  focusNextWeek: string;
  weekRating: WeekRating | null;
  habits: readonly Habit[];
  /** The wizard's "Complete review" button (and any error); left out for a finished review. */
  action?: ReactNode;
}

const RATING_WORDS: Record<WeekRating, string> = {
  1: 'Rough week',
  2: 'Below par',
  3: 'Okay',
  4: 'Good week',
  5: 'Great week',
};

/**
 * Step 7, "Summary & apply" (§3), and the read-only view of a finished review: everything that
 * was written, and what was decided for each habit. Completing the review only applies what's
 * shown here — nothing new is decided on this screen.
 */
export function ReviewSummary({
  habitStats,
  identityVotes,
  reflection,
  decisions,
  focusNextWeek,
  weekRating,
  habits,
  action,
}: ReviewSummaryProps) {
  const totalVotes = identityVotes.reduce((sum, v) => sum + v.votes, 0);
  const prompts: { label: string; text: string }[] = [
    { label: 'Wins', text: reflection.wins },
    { label: 'Challenges', text: reflection.challenges },
    { label: 'Lessons', text: reflection.lessons },
    { label: 'Identity', text: reflection.identity },
  ].filter((p) => p.text);

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-xl bg-surface-muted p-4">
        <h3 className="mb-2 text-sm font-semibold">This week</h3>
        <p className="text-sm">
          {habitStats.reduce((sum, s) => sum + s.done, 0)} completions across {habitStats.length}{' '}
          habit{habitStats.length === 1 ? '' : 's'}
          {totalVotes > 0 && ` · ${totalVotes} identity vote${totalVotes === 1 ? '' : 's'}`}
          {weekRating != null && ` · ${RATING_WORDS[weekRating]}`}
        </p>
      </section>

      {prompts.length > 0 && (
        <section aria-label="Reflection" className="flex flex-col gap-3">
          {prompts.map((p) => (
            <div key={p.label}>
              <h4 className="text-sm font-semibold">{p.label}</h4>
              <p className="text-sm text-ink-muted">{p.text}</p>
            </div>
          ))}
        </section>
      )}

      <section aria-label="Decisions" className="flex flex-col gap-2">
        <h3 className="text-sm font-semibold">Decisions</h3>
        {decisions.length === 0 ? (
          <p className="text-sm text-ink-muted">No habits yet.</p>
        ) : (
          <ul className="flex flex-col gap-1.5 text-sm">
            {decisions.map((decision) => {
              const habit = habits.find((h) => h.id === decision.habitId);
              return (
                <li key={decision.habitId} className="flex flex-wrap justify-between gap-x-3">
                  <span className="min-w-0 truncate">{habit?.name ?? 'A habit'}</span>
                  <span className="font-medium">
                    {DECISION_LABELS[decision.decision]}
                    {decision.decision === 'redesign' &&
                      decision.lawToFix &&
                      habit &&
                      ` · ${LAW_TITLES[habit.kind][decision.lawToFix]}`}
                  </span>
                  {decision.enjoyment && (
                    <span className="basis-full text-xs text-ink-muted">
                      It felt: {ENJOYMENT_LABELS[decision.enjoyment]}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {focusNextWeek && (
        <section
          aria-label="Focus for next week"
          className="rounded-xl border border-brand/30 bg-brand-soft p-4"
        >
          <h3 className="text-sm font-semibold">Focus for next week</h3>
          <p className="mt-1 text-sm">{focusNextWeek}</p>
        </section>
      )}

      {action}
    </div>
  );
}
