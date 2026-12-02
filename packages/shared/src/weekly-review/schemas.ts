import { z } from 'zod';
import { LocalDateSchema } from '../dates.js';
import { MeasureSchema, ScheduleSchema } from '../designer/schemas.js';
import { LawSchema, SlipCategorySchema } from '../slip-ups/schemas.js';

/*
 * Module 4 · Weekly Review (docs/03-data-model.md §3.6, docs/modules/04-weekly-review.md). The API
 * validates every request with these schemas and the web wizard validates with the very same ones.
 */

const tooLong = (max: number) => `Keep it under ${max} characters`;

/** Optional text: trimmed; empty, null or missing all mean "not written yet". */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, tooLong(max))
    .nullish()
    .transform((value) => value ?? '');

export const REVIEW_STATUSES = ['draft', 'completed'] as const;
export const ReviewStatusSchema = z.enum(REVIEW_STATUSES);
export type ReviewStatus = z.infer<typeof ReviewStatusSchema>;

/**
 * What the review does to a habit (§3.6, §4). `keep` and `redesign` don't change the habit record
 * itself: `redesign` only flags the habit on the review (Today links to the Designer from there).
 */
export const HABIT_DECISIONS = [
  'keep',
  'level-up',
  'scale-down',
  'redesign',
  'pause',
  'archive',
] as const;
export const HabitDecisionSchema = z.enum(HABIT_DECISIONS, {
  error: 'Choose a decision for this habit',
});
export type HabitDecision = z.infer<typeof HabitDecisionSchema>;

/**
 * How a habit felt this week (Weekly Review §10, Ch. 19: boredom is the greatest threat). Asked in
 * the review, never at check-in, and always optional.
 */
export const ENJOYMENTS = ['chore', 'ok', 'enjoyable'] as const;
export const EnjoymentSchema = z.enum(ENJOYMENTS, { error: 'Choose how it felt' });
export type Enjoyment = z.infer<typeof EnjoymentSchema>;

/** Optional on input: missing, null and empty all mean "not answered". */
const enjoymentField = EnjoymentSchema.nullish();

const REFLECTION_MAX = 1000;
export const FOCUS_NEXT_WEEK_MAX = 200;
export const DECISION_NOTE_MAX = 300;

export const WeekRatingSchema = z.union([1, 2, 3, 4, 5].map((n) => z.literal(n)));
export type WeekRating = z.infer<typeof WeekRatingSchema>;

/* ---------- Frozen snapshot (§3.6: `habitStats`, written once by the server) ---------- */

export const HabitWeekStatsSchema = z.object({
  habitId: z.uuid(),
  habitName: z.string(),
  due: z.number().int().nonnegative(),
  done: z.number().int().nonnegative(),
  minimum: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  missed: z.number().int().nonnegative(),
  /** 0–1, this week only (the same formula as the Tracker's `consistency`, §5.5). */
  consistency: z.number().min(0).max(1),
  /** Misses in the week followed by a completion on the next due day. */
  recoveries: z.number().int().nonnegative(),
  slipUps: z.number().int().nonnegative(),
});
export type HabitWeekStats = z.infer<typeof HabitWeekStatsSchema>;

export const IdentityWeekVotesSchema = z.object({
  identityId: z.uuid(),
  votes: z.number().int().nonnegative(),
});
export type IdentityWeekVotes = z.infer<typeof IdentityWeekVotesSchema>;

/* ---------- Reflection prompts (§3 steps 2, 3, 5) ---------- */

export const ReflectionSchema = z.object({
  wins: optionalText(REFLECTION_MAX),
  challenges: optionalText(REFLECTION_MAX),
  lessons: optionalText(REFLECTION_MAX),
  identity: optionalText(REFLECTION_MAX),
});
export type Reflection = z.infer<typeof ReflectionSchema>;

export const EMPTY_REFLECTION: Reflection = { wins: '', challenges: '', lessons: '', identity: '' };

/* ---------- Decisions (§3 step 4, §4) ---------- */

const noteField = optionalText(DECISION_NOTE_MAX).transform((value) => value || null);

/**
 * What `POST /reviews/:weekStart/complete` accepts per habit: the decision, plus whatever the
 * decision's dialog collects to apply it. Only `decision`, `lawToFix` and `note` are kept on the
 * saved review (`ReviewDecisionSchema`) — `measure` / `schedule` are applied to the habit, not
 * frozen into the review, so a later habit edit can't make the stored snapshot inconsistent.
 */
export const ReviewDecisionInputSchema = z.discriminatedUnion('decision', [
  z.object({
    habitId: z.uuid(),
    decision: z.literal('keep'),
    note: noteField,
    enjoyment: enjoymentField,
  }),
  z.object({
    habitId: z.uuid(),
    decision: z.literal('level-up'),
    /** The new (bigger) target, suggested at +5–10%. */
    measure: MeasureSchema,
    fullVersion: optionalText(200).transform((value) => value || null),
    note: noteField,
    enjoyment: enjoymentField,
  }),
  z.object({
    habitId: z.uuid(),
    decision: z.literal('scale-down'),
    /** A smaller target, fewer days, or both. */
    measure: MeasureSchema.optional(),
    schedule: ScheduleSchema.optional(),
    note: noteField,
    enjoyment: enjoymentField,
  }),
  z.object({
    habitId: z.uuid(),
    decision: z.literal('redesign'),
    lawToFix: LawSchema,
    note: noteField,
    enjoyment: enjoymentField,
  }),
  z.object({
    habitId: z.uuid(),
    decision: z.literal('pause'),
    note: noteField,
    enjoyment: enjoymentField,
  }),
  z.object({
    habitId: z.uuid(),
    decision: z.literal('archive'),
    note: noteField,
    enjoyment: enjoymentField,
  }),
]);
export type ReviewDecisionInput = z.infer<typeof ReviewDecisionInputSchema>;

/** A decision as frozen into the saved review (§3.6). */
export const ReviewDecisionSchema = z.object({
  habitId: z.uuid(),
  decision: HabitDecisionSchema,
  lawToFix: LawSchema.nullable(),
  note: z.string().nullable(),
  /** How the habit felt this week. Reviews saved before Phase 7 have none. */
  enjoyment: EnjoymentSchema.nullable().default(null),
});
export type ReviewDecision = z.infer<typeof ReviewDecisionSchema>;

/** Strips the apply-only fields (`measure`, `schedule`, `fullVersion`) before saving. */
export function reviewDecisionOf(input: ReviewDecisionInput): ReviewDecision {
  return {
    habitId: input.habitId,
    decision: input.decision,
    lawToFix: input.decision === 'redesign' ? input.lawToFix : null,
    note: input.note,
    enjoyment: input.enjoyment ?? null,
  };
}

/* ---------- Draft (§5 rule 3: auto-saved at each step) ---------- */

/**
 * `PUT /reviews/:weekStart` (with `If-Match`): the whole draft, as the wizard has it so far. Every
 * field defaults to "not filled in yet", so the first save (step 1 has no input) is just as valid
 * as the last.
 */
export const ReviewDraftInputSchema = z.object({
  reflection: ReflectionSchema.partial()
    .transform((value) => ({ ...EMPTY_REFLECTION, ...value }))
    .default(EMPTY_REFLECTION),
  decisions: z.array(ReviewDecisionInputSchema).default([]),
  focusNextWeek: optionalText(FOCUS_NEXT_WEEK_MAX),
  weekRating: WeekRatingSchema.nullish().transform((value) => value ?? null),
});
export type ReviewDraftInput = z.infer<typeof ReviewDraftInputSchema>;

/** `POST /reviews/:weekStart/complete` (with `If-Match`): the final draft, plus `today`. */
export const ReviewCompleteRequestSchema = ReviewDraftInputSchema.extend({
  today: LocalDateSchema,
});
export type ReviewCompleteRequest = z.infer<typeof ReviewCompleteRequestSchema>;

/* ---------- Saved review (response) ---------- */

export const WeeklyReviewSchema = z.object({
  id: z.uuid(),
  /** Unique per user; aligned to `settings.weekStartsOn`. */
  weekStart: LocalDateSchema,
  status: ReviewStatusSchema,
  habitStats: z.array(HabitWeekStatsSchema),
  identityVotes: z.array(IdentityWeekVotesSchema),
  reflection: ReflectionSchema,
  decisions: z.array(ReviewDecisionSchema),
  focusNextWeek: z.string(),
  weekRating: WeekRatingSchema.nullable(),
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  completedAt: z.iso.datetime().nullable(),
});
export type WeeklyReview = z.infer<typeof WeeklyReviewSchema>;

export const WeekStartParamsSchema = z.object({ weekStart: LocalDateSchema });
export type WeekStartParams = z.infer<typeof WeekStartParamsSchema>;

export const ReviewListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  /** Newest-first keyset pagination: items strictly before this `weekStart`. */
  cursor: LocalDateSchema.optional(),
});
export type ReviewListQuery = z.infer<typeof ReviewListQuerySchema>;

export const ReviewListResponseSchema = z.object({
  items: z.array(WeeklyReviewSchema),
  nextCursor: LocalDateSchema.nullable(),
});
export type ReviewListResponse = z.infer<typeof ReviewListResponseSchema>;

/* ---------- Preview (`GET /reviews/:weekStart/preview`, computed live) ---------- */

export const GoldilocksSuggestionSchema = z.object({
  habitId: z.uuid(),
  decision: z.enum(['level-up', 'keep', 'scale-down', 'redesign']),
  reason: z.string(),
  /** A `redesign` suggestion names the law to fix (today only `attractive`, from "a chore"). */
  lawToFix: LawSchema.optional(),
  /** An extra line shown under the reason (e.g. a level-up that felt dull). */
  note: z.string().optional(),
  /** Rule 4 (§5.8): 3 or more slip-ups shared this category this week. */
  obstacleCategory: SlipCategorySchema.optional(),
});
export type GoldilocksSuggestionResponse = z.infer<typeof GoldilocksSuggestionSchema>;

export const WeekComparisonSchema = z.object({
  habitId: z.uuid(),
  /** This week's consistency minus last week's. Null without a comparable previous week. */
  consistencyChange: z.number().nullable(),
});
export type WeekComparisonResponse = z.infer<typeof WeekComparisonSchema>;

export const ReviewPreviewSchema = z.object({
  weekStart: LocalDateSchema,
  weekEnd: LocalDateSchema,
  /** Rule 2: the review day fell inside a week that hasn't ended yet. */
  inProgress: z.boolean(),
  habitStats: z.array(HabitWeekStatsSchema),
  identityVotes: z.array(IdentityWeekVotesSchema),
  comparison: z.array(WeekComparisonSchema),
  suggestions: z.array(GoldilocksSuggestionSchema),
});
export type ReviewPreview = z.infer<typeof ReviewPreviewSchema>;

export const REVIEW_ALREADY_COMPLETED = 'This review was already completed';
