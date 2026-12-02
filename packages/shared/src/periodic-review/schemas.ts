import { z } from 'zod';
import { LocalDateSchema } from '../dates.js';
import { InsightsSchema } from '../insights/schemas.js';

/*
 * Monthly and annual review (docs/modules/08-periodic-review.md): Atomic Habits ch. 20. A monthly
 * review looks at a calendar month, an annual review at a calendar year and adds an integrity
 * report: do the identities and core values you wrote down match what you actually did?
 */

export const PERIOD_KINDS = ['monthly', 'annual'] as const;
export const PeriodKindSchema = z.enum(PERIOD_KINDS);
export type PeriodKind = z.infer<typeof PeriodKindSchema>;

export const PERIOD_REVIEW_STATUSES = ['draft', 'completed'] as const;
export const PeriodReviewStatusSchema = z.enum(PERIOD_REVIEW_STATUSES);
export type PeriodReviewStatus = z.infer<typeof PeriodReviewStatusSchema>;

export const PERIOD_TEXT_MAX = 600;
export const VALUE_MAX = 40;
export const VALUES_MAX = 7;
export const INTEGRITY_NOTE_MAX = 300;

/** `2026-11` for a month, `2026` for a year. */
export const MonthKeySchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Expected YYYY-MM');
export const YearKeySchema = z.string().regex(/^\d{4}$/, 'Expected YYYY');

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .nullish()
    .transform((value) => value ?? '');

/** The person's own answer to "did I live by this identity?". */
export const INTEGRITY_ANSWERS = ['yes', 'partly', 'no'] as const;
export const IntegrityAnswerSchema = z.enum(INTEGRITY_ANSWERS);
export type IntegrityAnswer = z.infer<typeof IntegrityAnswerSchema>;

export const PeriodReflectionSchema = z.object({
  wins: text(PERIOD_TEXT_MAX),
  challenges: text(PERIOD_TEXT_MAX),
  lessons: text(PERIOD_TEXT_MAX),
  /** The one focus for the next month (monthly) or year (annual). Required to complete. */
  focus: text(PERIOD_TEXT_MAX),
  rating: z.number().int().min(1).max(5).nullish().default(null),
  /** Annual only: core values, written down once a year. */
  values: z
    .array(z.string().trim().min(1).max(VALUE_MAX, `Keep it under ${VALUE_MAX} characters`))
    .max(VALUES_MAX, `Keep it to ${VALUES_MAX} values`)
    .default([])
    .transform((values) => [...new Set(values)]),
  /** Annual only: the answer per identity. */
  integrity: z
    .array(
      z.object({
        identityId: z.uuid(),
        answer: IntegrityAnswerSchema,
        note: text(INTEGRITY_NOTE_MAX),
      }),
    )
    .max(50)
    .default([]),
});
export type PeriodReflectionInput = z.input<typeof PeriodReflectionSchema>;
export type PeriodReflection = z.output<typeof PeriodReflectionSchema>;

export const EMPTY_PERIOD_REFLECTION: PeriodReflection = {
  wins: '',
  challenges: '',
  lessons: '',
  focus: '',
  rating: null,
  values: [],
  integrity: [],
};

/** How well the facts back up an identity: ≥ 80 % strong, ≥ 50 % mixed, below that weak. */
export const ALIGNMENTS = ['strong', 'mixed', 'weak', 'untested'] as const;
export const AlignmentSchema = z.enum(ALIGNMENTS);
export type Alignment = z.infer<typeof AlignmentSchema>;

export const IdentityIntegritySchema = z.object({
  identityId: z.uuid(),
  /** Frozen with the review: the identity may be reworded later. */
  statement: z.string(),
  votes: z.number().int().nonnegative(),
  completed: z.number().int().nonnegative(),
  due: z.number().int().nonnegative(),
  rate: z.number().min(0).max(1).nullable(),
  alignment: AlignmentSchema,
});
export type IdentityIntegrity = z.infer<typeof IdentityIntegritySchema>;

export const PeriodStatsSchema = z.object({
  insights: InsightsSchema,
  /** The previous month's (or year's) overall rate, to compare with. */
  previousRate: z.number().min(0).max(1).nullable(),
  identities: z.array(IdentityIntegritySchema),
});
export type PeriodStats = z.infer<typeof PeriodStatsSchema>;

/** `GET/PUT/POST /periodic-reviews/:kind/:period…` */
export const PeriodParamsSchema = z
  .object({ kind: PeriodKindSchema, period: z.string() })
  .superRefine((value, ctx) => {
    const ok =
      value.kind === 'monthly'
        ? MonthKeySchema.safeParse(value.period).success
        : YearKeySchema.safeParse(value.period).success;
    if (!ok) {
      ctx.addIssue({
        code: 'custom',
        path: ['period'],
        message: value.kind === 'monthly' ? 'Expected YYYY-MM' : 'Expected YYYY',
      });
    }
  });
export type PeriodParams = z.infer<typeof PeriodParamsSchema>;

export const PeriodDraftBodySchema = z.object({ reflection: PeriodReflectionSchema });
export type PeriodDraftBody = z.output<typeof PeriodDraftBodySchema>;

/** `POST …/complete`: the reflection to save with it (optional: the draft is used otherwise). */
export const PeriodCompleteBodySchema = z.object({
  reflection: PeriodReflectionSchema.optional(),
});
export type PeriodCompleteBody = z.output<typeof PeriodCompleteBodySchema>;

export const PeriodicReviewSchema = z.object({
  kind: PeriodKindSchema,
  period: z.string(),
  from: LocalDateSchema,
  to: LocalDateSchema,
  /** The month or year hasn't ended yet. */
  inProgress: z.boolean(),
  status: PeriodReviewStatusSchema,
  /** Live while a draft; frozen by `complete`. */
  stats: PeriodStatsSchema,
  reflection: PeriodReflectionSchema,
  completedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime().nullable(),
});
export type PeriodicReview = z.infer<typeof PeriodicReviewSchema>;

/**
 * One saved review, whole, as `GET /periodic-reviews` lists it: about 13 a year, a short list, so
 * the web app keeps all of them and shows or edits any one offline. `stats` is the frozen copy of
 * a completed review; a draft has none (its stats are live: `buildPeriodStats`).
 */
export const SavedPeriodicReviewSchema = z.object({
  kind: PeriodKindSchema,
  period: z.string(),
  status: PeriodReviewStatusSchema,
  reflection: PeriodReflectionSchema,
  stats: PeriodStatsSchema.nullable(),
  /** The frozen overall rate of a completed review; null for a draft. */
  rate: z.number().min(0).max(1).nullable(),
  completedAt: z.iso.datetime().nullable(),
  updatedAt: z.iso.datetime(),
});
export type SavedPeriodicReview = z.infer<typeof SavedPeriodicReviewSchema>;

export const PeriodicReviewListSchema = z.object({ items: z.array(SavedPeriodicReviewSchema) });
export type PeriodicReviewList = z.infer<typeof PeriodicReviewListSchema>;

export const PERIOD_ALREADY_COMPLETED = 'This review is completed and can’t be changed.';
export const PERIOD_NOT_STARTED = 'That period hasn’t started yet.';
export const FOCUS_REQUIRED = 'Write one focus before you complete the review.';
