import { z } from 'zod';
import { LocalDateSchema, WeekdaySchema } from '../dates.js';

/*
 * Module 1 · Habit Designer: identities and habits (docs/03-data-model.md §3.1–3.2,
 * docs/modules/01-habit-designer.md). The API validates every request with these schemas and the
 * web wizard validates with the very same ones, so the rules can't drift apart.
 */

/* ---------- Field helpers ---------- */

const tooLong = (max: number) => `Keep it under ${max} characters`;

/** Required text: trimmed, not empty. */
const requiredText = (max: number, required: string) =>
  z.string({ error: required }).trim().min(1, required).max(max, tooLong(max));

/*
 * The `.optional()` after a transform keeps the key optional in the parsed type too, so a record
 * can be written without listing every unset field.
 */

/** Optional text in the design: trimmed; empty or null means "not set" (the key is left out). */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, tooLong(max))
    .nullish()
    .transform((value) => value || undefined)
    .optional();

/**
 * Optional text stored in its own column: trimmed; empty or null clears it (null).
 * `undefined` stays undefined, so a PATCH without the field leaves it unchanged.
 */
const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, tooLong(max))
    .nullish()
    .transform((value) => (value === undefined ? undefined : value || null))
    .optional();

/** Optional nested object: null is the same as leaving it out. */
const optionalObject = <T extends z.ZodType>(schema: T) =>
  schema
    .nullish()
    .transform((value) => value ?? undefined)
    .optional();

export const RecordIdParamsSchema = z.object({ id: z.uuid({ error: 'Expected a UUID' }) });
export type RecordIdParams = z.infer<typeof RecordIdParamsSchema>;

/**
 * The device's local date when the user made the change (`YYYY-MM-DD`). The server never guesses
 * "today" from a timestamp (docs/03-data-model.md §2), so changes that apply "from today"
 * (schedule, measure, pause, resume…) carry it.
 */
export const TodaySchema = LocalDateSchema;

/* ---------- Identity (§3.1) ---------- */

export const IDENTITY_STATUSES = ['active', 'archived'] as const;
export const IdentityStatusSchema = z.enum(IDENTITY_STATUSES);
export type IdentityStatus = z.infer<typeof IdentityStatusSchema>;

export const IDENTITY_STATEMENT_MAX = 200;

/** `PUT /identities/:id` (create). */
export const IdentityInputSchema = z.object({
  statement: requiredText(
    IDENTITY_STATEMENT_MAX,
    'Write who you want to become, e.g. “I am someone who moves every day”',
  ),
  /** The deeper reason, or the outcome it serves. */
  why: nullableText(500),
  /** Optional outcome goal for context ("Run a 10K in March"). */
  goal: nullableText(200),
});
export type IdentityInput = z.infer<typeof IdentityInputSchema>;

/** `PATCH /identities/:id` (with `If-Match`): only the changed fields. `null` clears why / goal. */
export const IdentityPatchSchema = IdentityInputSchema.partial().refine(
  (patch) => Object.values(patch).some((value) => value !== undefined),
  { message: 'Nothing to update' },
);
export type IdentityPatch = z.infer<typeof IdentityPatchSchema>;

export const IdentitySchema = z.object({
  id: z.uuid(),
  statement: z.string(),
  why: z.string().nullable(),
  goal: z.string().nullable(),
  status: IdentityStatusSchema,
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Identity = z.infer<typeof IdentitySchema>;

export const IdentityListResponseSchema = z.object({ items: z.array(IdentitySchema) });
export type IdentityListResponse = z.infer<typeof IdentityListResponseSchema>;

export const IdentityListQuerySchema = z.object({ status: IdentityStatusSchema.optional() });

/* ---------- Habit building blocks (§3.2) ---------- */

export const HABIT_KINDS = ['build', 'break'] as const;
export const HabitKindSchema = z.enum(HABIT_KINDS, { error: 'Choose build or break' });
export type HabitKind = z.infer<typeof HabitKindSchema>;

export const HABIT_STATUSES = ['active', 'paused', 'archived'] as const;
export const HabitStatusSchema = z.enum(HABIT_STATUSES);
export type HabitStatus = z.infer<typeof HabitStatusSchema>;

/** Colour token names (the web app maps each to a design token, never a raw colour). */
export const HABIT_COLORS = [
  'teal',
  'blue',
  'violet',
  'pink',
  'red',
  'orange',
  'amber',
  'green',
] as const;
export const HabitColorSchema = z.enum(HABIT_COLORS, { error: 'Pick one of the colours' });
export type HabitColor = z.infer<typeof HabitColorSchema>;

export const LAWS = ['obvious', 'attractive', 'easy', 'satisfying'] as const;
export type Law = (typeof LAWS)[number];

/** A clock time, 24-hour `HH:MM`. Structured so Today can sort by it and reminders can use it. */
export const TimeOfDaySchema = z
  .string({ error: 'When will you do it?' })
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Enter a time like 07:30');

/** "I will [behavior] at [time] in [location]" (Law 1, Ch. 5). */
export const ImplementationIntentionSchema = z.object({
  behavior: requiredText(120, 'What will you do?'),
  time: TimeOfDaySchema,
  location: requiredText(80, 'Where will you do it?'),
});
export type ImplementationIntention = z.infer<typeof ImplementationIntentionSchema>;

/**
 * "After [current habit], I will [new habit]" (Ch. 5). `afterHabitId` links another habit of the
 * user; `anchor` is always kept as text, so it still reads well if that habit is archived.
 */
/** The habit-stack anchor's limit (also the cut applied to a Designer §10 prefill link). */
export const HABIT_STACK_ANCHOR_MAX = 120;

export const HabitStackSchema = z.object({
  afterHabitId: z
    .uuid({ error: 'Unknown habit' })
    .nullish()
    .transform((value) => value ?? undefined)
    .optional(),
  anchor: requiredText(HABIT_STACK_ANCHOR_MAX, 'What do you already do every day?'),
});
export type HabitStack = z.infer<typeof HabitStackSchema>;

export const FRICTION_REDUCERS_MAX = 10;

/** The environment cue's limit (also the cut applied to a Designer §10 prefill link). */
export const ENVIRONMENT_CUE_MAX = 200;

/**
 * The Four Laws design. For `build` habits the laws read as written. For `break` habits the same
 * slots hold the INVERSION: obvious → invisible, attractive → unattractive, easy → difficult,
 * satisfying → unsatisfying. The rules that depend on the kind are in `habitDesignIssues()`.
 */
export const FourLawsDesignSchema = z.object({
  obvious: z
    .object({
      /** Required for build habits. */
      implementationIntention: optionalObject(ImplementationIntentionSchema),
      habitStack: optionalObject(HabitStackSchema),
      /** Build: the visible cue you set up. Break: how you remove or hide the cue. */
      environmentCue: optionalText(ENVIRONMENT_CUE_MAX),
    })
    .prefault({}),
  attractive: z
    .object({
      /** Build: "only do [want] while doing [need]". Break: the real costs. */
      temptationBundle: optionalText(200),
      /** Build: "I get to…". Break: the benefit of avoiding it. */
      reframe: optionalText(200),
      motivationRitual: optionalText(200),
      /** People for whom this behaviour is normal (or, for break, who help you avoid it). */
      culture: optionalText(200),
    })
    .prefault({}),
  easy: z
    .object({
      /** Required for build habits: the habit made so small you can always do it. */
      twoMinuteVersion: optionalText(120),
      /** Build: friction removed ("lay out clothes the night before"). Break: friction added. */
      frictionReducers: z
        .array(z.string().trim().max(200, tooLong(200)))
        .max(FRICTION_REDUCERS_MAX, `Up to ${FRICTION_REDUCERS_MAX} items`)
        .default([])
        .transform((items) => items.filter(Boolean)),
      commitmentDevice: optionalText(200),
    })
    .prefault({}),
  satisfying: z
    .object({
      /** Build: an immediate reward. Break: an immediate cost. */
      immediateReward: optionalText(200),
      accountabilityPartner: optionalText(120),
    })
    .prefault({}),
});
export type FourLawsDesign = z.infer<typeof FourLawsDesignSchema>;

const sortedUniqueDays = <T extends number>(days: T[]) => [...new Set(days)].sort((a, b) => a - b);

export const ScheduleSchema = z.discriminatedUnion(
  'type',
  [
    z.object({ type: z.literal('daily') }),
    z.object({
      type: z.literal('specificDays'),
      /** 0 = Sunday … 6 = Saturday. Stored sorted, without duplicates. */
      days: z
        .array(WeekdaySchema)
        .min(1, 'Pick at least one day')
        .max(7)
        .transform(sortedUniqueDays),
    }),
    z.object({
      type: z.literal('timesPerWeek'),
      times: z
        .number({ error: 'How many times a week?' })
        .int('Use a whole number')
        .min(1, 'At least once a week')
        .max(7, 'At most 7 times a week'),
    }),
  ],
  { error: 'Choose how often: every day, specific days or a number of times a week' },
);
export type Schedule = z.infer<typeof ScheduleSchema>;

export const MeasureSchema = z.discriminatedUnion(
  'type',
  [
    /** Yes / no. */
    z.object({ type: z.literal('check') }),
    /** e.g. 20 push-ups. */
    z.object({
      type: z.literal('count'),
      target: z
        .number({ error: 'Set a target number' })
        .int('Use a whole number')
        .min(1, 'At least 1')
        .max(100_000, 'That target is too big'),
      unit: requiredText(24, 'Add a unit, e.g. “push-ups” or “pages”'),
    }),
    /** e.g. 30 minutes of reading. */
    z.object({
      type: z.literal('duration'),
      targetMinutes: z
        .number({ error: 'Set a number of minutes' })
        .int('Use whole minutes')
        .min(1, 'At least 1 minute')
        .max(1440, 'At most 24 hours'),
    }),
  ],
  { error: 'Choose how to measure it: check, count or duration' },
);
export type Measure = z.infer<typeof MeasureSchema>;

export const ScheduleChangeSchema = z.object({ from: LocalDateSchema, schedule: ScheduleSchema });
export type ScheduleChange = z.infer<typeof ScheduleChangeSchema>;

export const HabitLevelChangeSchema = z.object({
  date: LocalDateSchema,
  level: z.number().int().positive(),
  measure: MeasureSchema,
  note: z.string().optional(),
});
export type HabitLevelChange = z.infer<typeof HabitLevelChangeSchema>;

/** A pause: `from` and `to` are inclusive. `to` is missing while the pause is still open. */
export const PausePeriodSchema = z.object({
  from: LocalDateSchema,
  to: LocalDateSchema.optional(),
});
export type PausePeriod = z.infer<typeof PausePeriodSchema>;

/* ---------- Business rules that span fields (Module 1 §4) ---------- */

export interface RuleIssue {
  path: (string | number)[];
  message: string;
}

/** Just enough of a habit to check its design rules. Tolerates a half-filled wizard draft. */
export interface HabitRulesSource {
  kind?: HabitKind | null;
  design?: {
    obvious?: { implementationIntention?: unknown; environmentCue?: string | null } | null;
    easy?: {
      twoMinuteVersion?: string | null;
      frictionReducers?: readonly (string | null | undefined)[] | null;
      commitmentDevice?: string | null;
    } | null;
  } | null;
  measure?: { type?: string } | null;
}

const filled = (text: string | null | undefined) => Boolean(text?.trim());

export const MISSING_TWO_MINUTE_VERSION =
  'Add a 2-minute version: the habit made so small you can always do it';
export const MISSING_BREAK_STRATEGY =
  'Add at least one way to break it: hide the cue (Invisible) or add friction here';
export const BREAK_MEASURE_ONLY_CHECK = 'Break habits are tracked as clean days (check)';

/**
 * The Four Laws rules that depend on the habit's kind:
 * 1. A build habit needs a full implementation intention and a 2-minute version.
 * 2. A break habit needs at least one "invisible" or "difficult" strategy, and is tracked as
 *    clean days (a `check` measure).
 *
 * Paths point at the field to fix, so the wizard can show each message on its step.
 */
export function habitDesignIssues(habit: HabitRulesSource): RuleIssue[] {
  const issues: RuleIssue[] = [];
  const obvious = habit.design?.obvious;
  const easy = habit.design?.easy;

  if (habit.kind === 'build') {
    if (!obvious?.implementationIntention) {
      const path = ['design', 'obvious', 'implementationIntention'];
      issues.push(
        { path: [...path, 'behavior'], message: 'What will you do?' },
        { path: [...path, 'time'], message: 'When will you do it?' },
        { path: [...path, 'location'], message: 'Where will you do it?' },
      );
    }
    if (!filled(easy?.twoMinuteVersion)) {
      issues.push({
        path: ['design', 'easy', 'twoMinuteVersion'],
        message: MISSING_TWO_MINUTE_VERSION,
      });
    }
  }

  if (habit.kind === 'break') {
    const invisible = filled(obvious?.environmentCue);
    const difficult = (easy?.frictionReducers ?? []).some(filled) || filled(easy?.commitmentDevice);
    if (!invisible && !difficult) {
      issues.push({
        path: ['design', 'easy', 'frictionReducers'],
        message: MISSING_BREAK_STRATEGY,
      });
    }
    if (habit.measure?.type !== undefined && habit.measure.type !== 'check') {
      issues.push({ path: ['measure', 'type'], message: BREAK_MEASURE_ONLY_CHECK });
    }
  }

  return issues;
}

/* ---------- Habit requests ---------- */

/** The habit name's limit (also the cut applied to a Designer §10 prefill link). */
export const HABIT_NAME_MAX = 60;

const HabitFieldsSchema = z.object({
  /** The identity this habit votes for. `null` (or left out) for none. */
  identityId: z.uuid({ error: 'Unknown identity' }).nullish(),
  kind: HabitKindSchema,
  /** Short label: "Morning run". */
  name: requiredText(HABIT_NAME_MAX, 'Name the habit'),
  /** An emoji. */
  icon: nullableText(16),
  color: HabitColorSchema,
  /** What "done" looks like at the current level. */
  fullVersion: nullableText(200),
  design: FourLawsDesignSchema,
  schedule: ScheduleSchema,
  measure: MeasureSchema,
  /** No due days before this. */
  startDate: LocalDateSchema,
});

/**
 * `PUT /habits/:id` (create). The server re-checks every Four Laws rule (`habitDesignIssues`),
 * so a client can't bypass them.
 */
export const HabitInputSchema = HabitFieldsSchema.extend({
  color: HabitColorSchema.default('teal'),
}).superRefine((habit, ctx) => {
  for (const issue of habitDesignIssues(habit)) {
    ctx.addIssue({ code: 'custom', path: issue.path, message: issue.message });
  }
});
export type HabitInput = z.infer<typeof HabitInputSchema>;

/**
 * `PATCH /habits/:id` (with `If-Match`): only the changed fields, plus `today`.
 * `design` is replaced as a whole. The kind can't change: past check-ins would change meaning.
 * Schedule and measure changes apply from `today` and are added to their history; the server
 * validates the merged habit with the same rules as a create.
 */
export const HabitPatchSchema = HabitFieldsSchema.omit({ kind: true })
  .partial()
  .extend({ today: TodaySchema })
  .refine(
    ({ today: _today, ...changes }) => Object.values(changes).some((value) => value !== undefined),
    { message: 'Nothing to update' },
  );
export type HabitPatch = z.infer<typeof HabitPatchSchema>;
/** The fields a PATCH changes (everything but `today`). */
export type HabitChanges = Omit<HabitPatch, 'today'>;

/** `POST /habits/:id/pause | resume | archive | restore`. */
export const HabitActionRequestSchema = z.object({ today: TodaySchema });
export type HabitActionRequest = z.infer<typeof HabitActionRequestSchema>;

export const HABIT_ACTIONS = ['pause', 'resume', 'archive', 'restore'] as const;
export type HabitAction = (typeof HABIT_ACTIONS)[number];

export const HabitActionParamsSchema = RecordIdParamsSchema.extend({
  action: z.enum(HABIT_ACTIONS, { error: 'Unknown action' }),
});
export type HabitActionParams = z.infer<typeof HabitActionParamsSchema>;

/** `PUT /habits/order`: the habits' new order (any subset, e.g. one filter's list). */
export const ReorderHabitsRequestSchema = z.object({
  ids: z
    .array(z.uuid({ error: 'Unknown habit' }))
    .min(1, 'Give at least one habit')
    .max(500)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'Each habit can appear only once',
    }),
});
export type ReorderHabitsRequest = z.infer<typeof ReorderHabitsRequestSchema>;

export const HabitListQuerySchema = z.object({ status: HabitStatusSchema.optional() });

/* ---------- Habit record (responses) ---------- */

export const HabitSchema = z.object({
  id: z.uuid(),
  identityId: z.uuid().nullable(),
  kind: HabitKindSchema,
  name: z.string(),
  icon: z.string().nullable(),
  /** A colour retired in a later version falls back to the default. */
  color: HabitColorSchema.catch('teal'),
  fullVersion: z.string().nullable(),
  design: FourLawsDesignSchema,
  /** The current schedule (the last entry of `scheduleHistory`). */
  schedule: ScheduleSchema,
  /** Oldest first; the first entry starts at `startDate`. Edits never rewrite past due days. */
  scheduleHistory: z.array(ScheduleChangeSchema).min(1),
  measure: MeasureSchema,
  level: z.number().int().positive(),
  /** Oldest first; the first entry is level 1 at `startDate`. Also records measure changes. */
  levelHistory: z.array(HabitLevelChangeSchema).min(1),
  startDate: LocalDateSchema,
  status: HabitStatusSchema,
  /** Paused (and archived) days are not due, so no misses build up. */
  pausePeriods: z.array(PausePeriodSchema),
  sortOrder: z.number().int(),
  version: z.number().int().positive(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type Habit = z.infer<typeof HabitSchema>;

export const HabitListResponseSchema = z.object({ items: z.array(HabitSchema) });
export type HabitListResponse = z.infer<typeof HabitListResponseSchema>;
