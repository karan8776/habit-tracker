import { compareLocalDates, type DateRange, weekdayOf } from '../dates.js';
import { LAWS, type Law } from '../designer/schemas.js';
import {
  type PlanEffectiveness,
  planWasUsed,
  SLIP_CATEGORIES,
  type SlipCategory,
  type SlipPatterns,
  type SlipUp,
} from './schemas.js';

/*
 * Slip patterns (docs/modules/03-slip-up-planner.md §3.4): what tends to get in the way, on which
 * days, which law is weakest, and whether the if-then plans work. The Weekly Review reads them
 * (Phase 5), the habit page shows them, and `GET /slip-ups/patterns` serves the same numbers.
 */

/** Just what the patterns read from a slip-up. */
export type SlipFacts = Pick<
  SlipUp,
  'date' | 'category' | 'lawToStrengthen' | 'obstaclePlanId' | 'planOutcome'
>;

const effectiveness = (used: number, worked: number): PlanEffectiveness => ({
  used,
  worked,
  rate: used === 0 ? null : worked / used,
});

const inRange = (date: string, range: DateRange | undefined) =>
  !range || (compareLocalDates(date, range.start) >= 0 && compareLocalDates(date, range.end) <= 0);

/**
 * Counts by category, weekday and weakest law, plus plan effectiveness (`used-worked / used`),
 * for the slips in `range` (inclusive; all of them without one). Filter by habit beforehand to get
 * one habit's patterns.
 */
export function slipPatterns(slipUps: readonly SlipFacts[], range?: DateRange): SlipPatterns {
  const byCategory = Object.fromEntries(SLIP_CATEGORIES.map((c) => [c, 0])) as Record<
    SlipCategory,
    number
  >;
  const byLaw = Object.fromEntries(LAWS.map((law) => [law, 0])) as Record<Law, number>;
  const byWeekday = [0, 0, 0, 0, 0, 0, 0];
  const perPlan = new Map<string, { used: number; worked: number }>();
  let total = 0;
  let undiagnosed = 0;
  let used = 0;
  let worked = 0;

  for (const slip of slipUps) {
    if (!inRange(slip.date, range)) continue;
    total++;
    byCategory[slip.category]++;
    const weekday = weekdayOf(slip.date);
    byWeekday[weekday] = (byWeekday[weekday] ?? 0) + 1;
    if (slip.lawToStrengthen) byLaw[slip.lawToStrengthen]++;
    else undiagnosed++;

    const success = slip.planOutcome === 'used-worked';
    if (planWasUsed(slip.planOutcome)) {
      used++;
      if (success) worked++;
    }
    if (slip.obstaclePlanId !== null) {
      const plan = perPlan.get(slip.obstaclePlanId) ?? { used: 0, worked: 0 };
      if (planWasUsed(slip.planOutcome)) plan.used++;
      if (success) plan.worked++;
      perPlan.set(slip.obstaclePlanId, plan);
    }
  }

  return {
    total,
    byCategory,
    byWeekday,
    byLaw,
    undiagnosed,
    plans: effectiveness(used, worked),
    byPlan: [...perPlan]
      .map(([obstaclePlanId, plan]) => ({
        obstaclePlanId,
        ...effectiveness(plan.used, plan.worked),
      }))
      .sort((a, b) => b.used - a.used || a.obstaclePlanId.localeCompare(b.obstaclePlanId)),
  };
}

/** The categories that came up, most frequent first (ties in `SLIP_CATEGORIES` order). */
export function topCategories(
  patterns: Pick<SlipPatterns, 'byCategory'>,
): { category: SlipCategory; count: number }[] {
  return SLIP_CATEGORIES.map((category) => ({ category, count: patterns.byCategory[category] }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count);
}

/** The law diagnosed most often, if any (ties in `LAWS` order). */
export function weakestLaw(patterns: Pick<SlipPatterns, 'byLaw'>): Law | undefined {
  let best: Law | undefined;
  for (const law of LAWS) {
    if (patterns.byLaw[law] > 0 && (!best || patterns.byLaw[law] > patterns.byLaw[best])) {
      best = law;
    }
  }
  return best;
}

/** One plan's usage from the slips: used, worked and the rate (0 when never named). */
export function planUsage(
  patterns: Pick<SlipPatterns, 'byPlan'>,
  planId: string,
): PlanEffectiveness {
  const plan = patterns.byPlan.find((p) => p.obstaclePlanId === planId);
  return plan ? effectiveness(plan.used, plan.worked) : effectiveness(0, 0);
}
