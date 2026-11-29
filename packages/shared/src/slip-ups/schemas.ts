import { z } from 'zod';
import { LocalDateSchema } from '../dates.js';
import { LAWS } from '../designer/schemas.js';

/*
 * Module 3 · Slip-up Planner: if-then plans and slip-ups (docs/03-data-model.md §3.4–3.5,
 * docs/modules/03-slip-up-planner.md). The API validates every request with these schemas and the
 * web app builds its plans and slip-ups with the very same ones.
 */

const tooLong = (max: number) => `Keep it under ${max} characters`;

/** Required text: trimmed, not empty. */
const requiredText = (max: number, required: string) =>
  z.string({ error: required }).trim().min(1, required).max(max, tooLong(max));

/** What got in the way (§3.1). `other` for anything else. */
export const SLIP_CATEGORIES = [
  'time',
  'energy',
  'environment',
  'social',
  'emotional',
  'travel',
  'health',
  'forgot',
  'other',
] as const;
export const SlipCategorySchema = z.enum(SLIP_CATEGORIES, { error: 'Pick what got in the way' });
export type SlipCategory = z.infer<typeof SlipCategorySchema>;

export const LawSchema = z.enum(LAWS, {
  error: 'Choose obvious, attractive, easy or satisfying',
});

/**
 * Did an if-then plan apply to the slip? (§3.2 step 2)
 * - `used-worked` / `used-failed`: the plan was used (it counts in `timesUsed`), and it helped or not
 * - `not-used`: a plan covered this, but it wasn't used
 * - `no-plan`: no plan covered it
 */
export const PLAN_OUTCOMES = ['used-worked', 'used-failed', 'not-used', 'no-plan'] as const;
export const PlanOutcomeSchema = z.enum(PLAN_OUTCOMES, { error: 'Say whether a plan applied' });
export type PlanOutcome = z.infer<typeof PlanOutcomeSchema>;

/** The plan was used, so it counts in the plan's `timesUsed`. */
export const planWasUsed = (outcome: PlanOutcome | null | undefined) =>
  outcome === 'used-worked' || outcome === 'used-failed';

/** A plan was named: used (or not) for this slip. `no-plan` names none. */
export const outcomeNamesPlan = (outcome: PlanOutcome) => outcome !== 'no-plan';

export const PLAN_TEXT_MAX = 200;
export const WHAT_HAPPENED_MAX = 200;
export const RECOVERY_ACTION_MAX = 200;

export const MISSING_IF_TRIGGER = 'What could get in the way? Finish the “If…”';
export const MISSING_THEN_RESPONSE = 'What will you do instead? Finish the “then I will…”';
export const MISSING_WHAT_HAPPENED = 'What happened? One line of facts is enough';
export const MISSING_RECOVERY_ACTION = 'Write your next step: every slip ends with one';
export const PLAN_REQUIRED = 'Pick the plan that applied';
export const PLAN_NOT_EXPECTED = 'No plan applied, so don’t name one';

/* ---------- If-then plans (§3.4) ---------- */

/** The editable fields of an if-then plan: "If [ifTrigger], then I will [thenResponse]". */
const PlanFieldsSchema = z.object({
  category: SlipCategorySchema,
  /** "I'm running late in the morning" (an "If" typed in front is fine too). */
  ifTrigger: requiredText(PLAN_TEXT_MAX, MISSING_IF_TRIGGER),
  /** "do the 2-minute version at lunch". */
  thenResponse: requiredText(PLAN_TEXT_MAX, MISSING_THEN_RESPONSE),
});

/** `PUT /plans/:id` (create, with the client's UUID). */
export const ObstaclePlanInputSchema = PlanFieldsSchema.extend({
  habitId: z.uuid({ error: 'Unknown habit' }),
  /** A disabled plan is kept (with its history) but not offered when a slip is logged. */
  active: z.boolean().default(true),
});
export type ObstaclePlanRequest = z.input<typeof ObstaclePlanInputSchema>;
export type ObstaclePlanInput = z.output<typeof ObstaclePlanInputSchema>;

/** `PATCH /plans/:id` (with `If-Match`): only the changed fields. The habit can't change. */
export const ObstaclePlanPatchSchema = PlanFieldsSchema.extend({ active: z.boolean() })
  .partial()
  .refine((patch) => Object.values(patch).some((value) => value !== undefined), {
    message: 'Nothing to update',
  });
export type ObstaclePlanPatch = z.infer<typeof ObstaclePlanPatchSchema>;

/** An if-then plan as the API returns it. Deleted plans are never listed. */
export const ObstaclePlanSchema = z.object({
  id: z.uuid(),
  habitId: z.uuid(),
  category: SlipCategorySchema,
  ifTrigger: z.string(),
  thenResponse: z.string(),
  /**
   * Slips that said this plan was used. A counter kept by the server: like a habit's position, it
   * doesn't bump `version`, so logging a slip never makes an edit of the plan conflict.
   */
  timesUsed: z.number().int().nonnegative(),
  active: z.boolean(),
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type ObstaclePlan = z.infer<typeof ObstaclePlanSchema>;

export const ObstaclePlanListResponseSchema = z.object({ items: z.array(ObstaclePlanSchema) });
export type ObstaclePlanListResponse = z.infer<typeof ObstaclePlanListResponseSchema>;

/** `GET /plans?habitId=`: every live plan of the user, or of one habit. */
export const PlanListQuerySchema = z.object({
  habitId: z.uuid({ error: 'Unknown habit' }).optional(),
});
export type PlanListQuery = z.infer<typeof PlanListQuerySchema>;

export const HabitPlansParamsSchema = z.object({ habitId: z.uuid({ error: 'Unknown habit' }) });
export type HabitPlansParams = z.infer<typeof HabitPlansParamsSchema>;

/* ---------- Slip-ups (§3.5) ---------- */

/** "Save as a new if-then plan" (§3.2 step 4): created with the slip, for the same habit. */
export const NewPlanSchema = PlanFieldsSchema.extend({ id: z.uuid({ error: 'Expected a UUID' }) });
export type NewPlan = z.infer<typeof NewPlanSchema>;

/**
 * `PUT /slip-ups/:id` (with the client's UUID). In one transaction the server stores the slip,
 * sets the day's check-in to `missed`, counts the plan as used, and creates `newPlan` if given.
 */
export const SlipUpInputSchema = z
  .object({
    habitId: z.uuid({ error: 'Unknown habit' }),
    /** The day it happened: today or a past day, never a future one. */
    date: LocalDateSchema,
    category: SlipCategorySchema,
    /** Short and factual, no blame. */
    whatHappened: requiredText(WHAT_HAPPENED_MAX, MISSING_WHAT_HAPPENED),
    /** The plan that applied, for every outcome but `no-plan`. */
    obstaclePlanId: z
      .uuid({ error: 'Unknown plan' })
      .nullish()
      .transform((value) => value ?? null),
    planOutcome: PlanOutcomeSchema.default('no-plan'),
    /** The diagnosis (optional): which of the Four Laws was weakest? */
    lawToStrengthen: LawSchema.nullish().transform((value) => value ?? null),
    /** Required: every slip ends with a next step (§4, rule 4). */
    recoveryAction: requiredText(RECOVERY_ACTION_MAX, MISSING_RECOVERY_ACTION),
    newPlan: NewPlanSchema.nullish().transform((value) => value ?? null),
  })
  .superRefine((input, ctx) => {
    if (outcomeNamesPlan(input.planOutcome) && input.obstaclePlanId === null) {
      ctx.addIssue({ code: 'custom', path: ['obstaclePlanId'], message: PLAN_REQUIRED });
    }
    if (!outcomeNamesPlan(input.planOutcome) && input.obstaclePlanId !== null) {
      ctx.addIssue({ code: 'custom', path: ['obstaclePlanId'], message: PLAN_NOT_EXPECTED });
    }
  });
/** What a client sends (optional fields may be left out). */
export type SlipUpRequest = z.input<typeof SlipUpInputSchema>;
/** A parsed slip-up: every field present, `null` when not set. */
export type SlipUpInput = z.output<typeof SlipUpInputSchema>;

/** A slip-up as the API returns it. Optional fields are `null`. */
export const SlipUpSchema = z.object({
  id: z.uuid(),
  habitId: z.uuid(),
  date: LocalDateSchema,
  category: SlipCategorySchema,
  whatHappened: z.string(),
  /** Kept when the plan is deleted later (the log then shows "a deleted plan"). */
  obstaclePlanId: z.uuid().nullable(),
  planOutcome: PlanOutcomeSchema,
  lawToStrengthen: LawSchema.nullable(),
  recoveryAction: z.string(),
  /** The if-then plan created from this slip ("Save as a new if-then plan"). */
  newPlanCreated: z.uuid().nullable(),
  /** Slip-ups are a log: written once, so it stays 1. */
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type SlipUp = z.infer<typeof SlipUpSchema>;

export const SlipUpListResponseSchema = z.object({ items: z.array(SlipUpSchema) });
export type SlipUpListResponse = z.infer<typeof SlipUpListResponseSchema>;

/** The default range of `GET /slip-ups` and `/slip-ups/patterns` without `from`: 90 days. */
export const SLIP_UP_LIST_DEFAULT_DAYS = 90;

/** `GET /slip-ups?from=&to=&habitId=` and `GET /slip-ups/patterns?…`. Both dates are inclusive. */
export const SlipUpListQuerySchema = z
  .object({
    from: LocalDateSchema.optional(),
    to: LocalDateSchema.optional(),
    habitId: z.uuid({ error: 'Unknown habit' }).optional(),
  })
  .refine(({ from, to }) => from === undefined || to === undefined || from <= to, {
    path: ['to'],
    message: '`to` must be on or after `from`',
  });
export type SlipUpListQuery = z.infer<typeof SlipUpListQuerySchema>;

/* ---------- Slip patterns (§3.4, input to the Weekly Review) ---------- */

const count = z.number().int().nonnegative();

export const PlanEffectivenessSchema = z.object({
  /** Slips where a plan was used (`used-worked` + `used-failed`). */
  used: count,
  /** …and it worked. */
  worked: count,
  /** `worked / used`, or null when no plan was used. */
  rate: z.number().min(0).max(1).nullable(),
});
export type PlanEffectiveness = z.infer<typeof PlanEffectivenessSchema>;

export const SlipPatternsSchema = z.object({
  /** Slips in the range. */
  total: count,
  /** Every category, with 0 for the ones that never came up. */
  byCategory: z.record(SlipCategorySchema, count),
  /** Index 0 = Sunday … 6 = Saturday (same numbering as schedules). */
  byWeekday: z.array(count).length(7),
  /** The weakest law, as diagnosed. Slips without a diagnosis are `undiagnosed`. */
  byLaw: z.record(LawSchema, count),
  undiagnosed: count,
  /** Plan effectiveness: `used-worked / used`. */
  plans: PlanEffectivenessSchema,
  /** The same per plan (plans named by a slip in the range), most used first. */
  byPlan: z.array(PlanEffectivenessSchema.extend({ obstaclePlanId: z.uuid() })),
});
export type SlipPatterns = z.infer<typeof SlipPatternsSchema>;
