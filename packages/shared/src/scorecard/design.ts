import {
  ENVIRONMENT_CUE_MAX,
  HABIT_KINDS,
  HABIT_NAME_MAX,
  HABIT_STACK_ANCHOR_MAX,
  type HabitKind,
} from '../designer/schemas.js';
import { type ScorecardItem, sortScorecard } from './schemas.js';

/*
 * Scorecard → Designer (docs/modules/05-scorecard.md SC-5, SC-6; Designer §10). Pure rules: which
 * behaviours can anchor a new habit, and what a `/habits/new?…` link may prefill.
 */

/** Field limits of the Designer the prefill is cut to — the very same ones `HabitInputSchema` enforces. */
export const PREFILL_LIMITS = {
  name: HABIT_NAME_MAX,
  anchor: HABIT_STACK_ANCHOR_MAX,
  cue: ENVIRONMENT_CUE_MAX,
} as const;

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

/**
 * Trims, collapses whitespace and cuts to the limit; an empty result is dropped. Cut by code
 * point, not UTF-16 length, so a character outside the Basic Multilingual Plane (most emoji) at
 * the boundary is dropped whole rather than split into a lone surrogate.
 */
function clean(value: string | null | undefined, max: number): string | undefined {
  const text = value?.replace(/\s+/g, ' ').trim();
  const cut = text ? Array.from(text).slice(0, max).join('').trim() : '';
  return cut ? cut : undefined;
}

/** Reads `kind`, `name`, `anchor` and `cue` from a link's query; anything else is ignored. */
export function parseDesignerPrefill(params: {
  get(name: string): string | null;
}): DesignerPrefill {
  const kind = params.get('kind');
  const prefill: DesignerPrefill = {
    ...((HABIT_KINDS as readonly string[]).includes(kind ?? '') ? { kind: kind as HabitKind } : {}),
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

/** True when a prefill carries anything to apply (not just a key set to `undefined`). */
export const hasPrefill = (prefill: DesignerPrefill): boolean =>
  Object.values(prefill).some((value) => value !== undefined);
