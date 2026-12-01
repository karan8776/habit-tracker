import type { HabitKind } from '../designer/schemas.js';
import { type ScorecardItem, sortScorecard } from './schemas.js';

/*
 * Scorecard → Designer (docs/modules/05-scorecard.md SC-5, SC-6; Designer §10). Pure rules: which
 * behaviours can anchor a new habit, and what a `/habits/new?…` link may prefill.
 */

/** Field limits of the Designer the prefill is cut to (the same as `HabitInputSchema`'s). */
export const PREFILL_LIMITS = { name: 60, anchor: 120, cue: 200 } as const;

/**
 * The behaviours offered as habit-stack anchors: the good (+) and neutral (=) ones, in the day's
 * order. A bad (−) behaviour is something to break, not to build on.
 */
export function scorecardAnchors<T extends ScorecardItem>(items: readonly T[]): T[] {
  return sortScorecard(items.filter((item) => item.rating !== 'negative'));
}

export interface DesignerPrefill {
  kind?: HabitKind;
  name?: string;
  anchor?: string;
  cue?: string;
}

/** Trims, collapses whitespace and cuts to the limit; an empty result is dropped. */
function clean(value: string | null | undefined, max: number): string | undefined {
  const text = value?.replace(/\s+/g, ' ').trim().slice(0, max).trim();
  return text ? text : undefined;
}

/** Reads `kind`, `name`, `anchor` and `cue` from a link's query; anything else is ignored. */
export function parseDesignerPrefill(params: {
  get(name: string): string | null;
}): DesignerPrefill {
  const kind = params.get('kind');
  const prefill: DesignerPrefill = {
    ...(kind === 'build' || kind === 'break' ? { kind } : {}),
  };
  const name = clean(params.get('name'), PREFILL_LIMITS.name);
  const anchor = clean(params.get('anchor'), PREFILL_LIMITS.anchor);
  const cue = clean(params.get('cue'), PREFILL_LIMITS.cue);
  if (name) prefill.name = name;
  if (anchor) prefill.anchor = anchor;
  if (cue) prefill.cue = cue;
  return prefill;
}

/** The Designer link for acting on one behaviour (SC-6): a `−` to break, a `+`/`=` as an anchor. */
export function designLinkForBehavior(item: Pick<ScorecardItem, 'behavior' | 'rating'>): string {
  const query =
    item.rating === 'negative'
      ? `kind=break&name=${encodeURIComponent(item.behavior)}`
      : `anchor=${encodeURIComponent(item.behavior)}`;
  return `/habits/new?${query}`;
}

/** True when a prefill carries anything to apply. */
export const hasPrefill = (prefill: DesignerPrefill): boolean => Object.keys(prefill).length > 0;
