import {
  type HabitKind,
  LAW_TITLES,
  slipPatterns,
  type SlipUp,
  topCategories,
  weakestLaw,
} from '@habit/shared';
import { weekdayNames } from '../../lib/format';
import { CATEGORY_LABELS } from './planner-text';

/**
 * Slip patterns (SP-8, docs/modules/03-slip-up-planner.md §3.4): what tends to get in the way, on
 * which day, the weakest law, and whether the plans help. The same `slipPatterns()` the Weekly
 * Review will use.
 */
export function SlipPatternsCard({
  kind,
  slipUps,
}: {
  kind: HabitKind;
  slipUps: readonly SlipUp[];
}) {
  const patterns = slipPatterns(slipUps);
  if (patterns.total === 0) return null;
  const categories = topCategories(patterns).slice(0, 3);
  const law = weakestLaw(patterns);
  const most = Math.max(...patterns.byWeekday);
  const days = weekdayNames();
  const weekdays = patterns.byWeekday.flatMap((count, day) =>
    count === most && most >= 2 ? [`${days[day]}s`] : [],
  );
  const { used, worked } = patterns.plans;

  return (
    <section aria-label="Slip patterns" className="rounded-xl bg-surface-muted p-4">
      <h3 className="mb-2 text-sm font-semibold">Patterns</h3>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[10rem_1fr]">
        <dt className="text-ink-muted">What gets in the way</dt>
        <dd>
          {categories
            .map(({ category, count }) => `${CATEGORY_LABELS[category]} (${count})`)
            .join(', ')}
        </dd>
        {weekdays.length > 0 && (
          <>
            <dt className="text-ink-muted">Most often on</dt>
            <dd>{weekdays.join(', ')}</dd>
          </>
        )}
        {law && (
          <>
            <dt className="text-ink-muted">Weakest law</dt>
            <dd>{LAW_TITLES[kind][law]}</dd>
          </>
        )}
        {used > 0 && (
          <>
            <dt className="text-ink-muted">If-then plans</dt>
            <dd>
              Helped {worked} of {used} {used === 1 ? 'time' : 'times'} they were used
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}
