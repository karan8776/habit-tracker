import {
  compareLocalDates,
  type Habit,
  type HabitChanges,
  HABIT_COLORS,
  type HabitInput,
  HabitInputSchema,
  habitDesignIssues,
  habitInputOf,
  type HabitKind,
  IdentityInputSchema,
  LAW_TITLES,
  type LibraryTemplate,
  type LocalDate,
  SLIP_CATEGORIES,
  type Measure,
  type Schedule,
  sameValue,
  START_DATE_IN_PAST,
  type Weekday,
} from '@habit/shared';
import { z } from 'zod';

/*
 * The Designer wizard's form (docs/modules/01-habit-designer.md §3). The form keeps every input as
 * typed (strings, and the values of every schedule and measure type, so switching types loses
 * nothing); `toHabitInput()` turns it into the API's shape, and validation runs the very same
 * shared schema the API uses, then shows each message on the step that owns the field.
 */

export const SCHEDULE_TYPES = ['daily', 'specificDays', 'timesPerWeek'] as const;
export const MEASURE_TYPES = ['check', 'count', 'duration'] as const;
export const IDENTITY_MODES = ['existing', 'new', 'none'] as const;

const text = z.string().catch('');

/** Parses a saved draft safely: anything malformed falls back to an empty field. */
export const DesignerValuesSchema = z.object({
  identity: z
    .object({
      mode: z.enum(IDENTITY_MODES).catch('none'),
      identityId: text,
      statement: text,
      why: text,
      goal: text,
    })
    .catch({ mode: 'none', identityId: '', statement: '', why: '', goal: '' }),
  /** The common habit the user started from (only steers the suggestions; never saved). */
  template: text,
  kind: z.enum(['build', 'break']).catch('build'),
  name: text,
  icon: text,
  color: z.enum(HABIT_COLORS).catch('teal'),
  intention: z
    .object({ behavior: text, time: text, location: text })
    .catch({ behavior: '', time: '', location: '' }),
  stack: z.object({ afterHabitId: text, anchor: text }).catch({ afterHabitId: '', anchor: '' }),
  environmentCue: text,
  temptationBundle: text,
  reframe: text,
  motivationRitual: text,
  culture: text,
  twoMinuteVersion: text,
  frictionReducers: z.array(z.object({ value: text })).catch([]),
  commitmentDevice: text,
  immediateReward: text,
  accountabilityPartner: text,
  scheduleType: z.enum(SCHEDULE_TYPES).catch('daily'),
  days: z.array(z.number().int().min(0).max(6)).catch([]),
  timesPerWeek: text,
  measureType: z.enum(MEASURE_TYPES).catch('check'),
  countTarget: text,
  countUnit: text,
  durationMinutes: text,
  startDate: text,
  fullVersion: text,
  /**
   * If-then plans drafted for a NEW habit (step 7), created right after it. Editing a habit
   * changes its saved plans directly instead.
   */
  plans: z
    .array(
      z.object({
        id: z.string(),
        category: z.enum(SLIP_CATEGORIES),
        ifTrigger: text,
        thenResponse: text,
      }),
    )
    .catch([]),
});

export type DesignerValues = z.infer<typeof DesignerValuesSchema>;
export type DesignerField =
  | Exclude<keyof DesignerValues, 'identity' | 'intention' | 'stack'>
  | `identity.${keyof DesignerValues['identity']}`
  | `intention.${keyof DesignerValues['intention']}`
  | `stack.${keyof DesignerValues['stack']}`;

/* ---------- Steps ---------- */

export const STEP_IDS = [
  'identity',
  'basics',
  'obvious',
  'attractive',
  'easy',
  'satisfying',
  'schedule',
  'plans',
  'review',
] as const;
export type StepId = (typeof STEP_IDS)[number];

/** The fields each step owns, so a validation message is shown on the right step. */
const STEP_FIELDS: Record<StepId, readonly DesignerField[]> = {
  identity: [
    'identity.mode',
    'identity.identityId',
    'identity.statement',
    'identity.why',
    'identity.goal',
  ],
  basics: ['kind', 'name', 'icon', 'color'],
  obvious: [
    'intention.behavior',
    'intention.time',
    'intention.location',
    'stack.afterHabitId',
    'stack.anchor',
    'environmentCue',
  ],
  attractive: ['temptationBundle', 'reframe', 'motivationRitual', 'culture'],
  easy: ['twoMinuteVersion', 'frictionReducers', 'commitmentDevice'],
  satisfying: ['immediateReward', 'accountabilityPartner'],
  schedule: [
    'scheduleType',
    'days',
    'timesPerWeek',
    'measureType',
    'countTarget',
    'countUnit',
    'durationMinutes',
    'startDate',
    'fullVersion',
  ],
  plans: ['plans'],
  review: [],
};

export const stepOfField = (field: DesignerField): StepId =>
  STEP_IDS.find((step) => STEP_FIELDS[step].includes(field)) ?? 'review';

/** "Obvious" for a build habit, "Invisible" for a break habit… */
export function stepTitle(step: StepId, kind: HabitKind): string {
  switch (step) {
    case 'identity':
      return 'Identity';
    case 'basics':
      return 'Basics';
    case 'obvious':
    case 'attractive':
    case 'easy':
    case 'satisfying':
      return LAW_TITLES[kind][step];
    case 'schedule':
      return 'Schedule';
    case 'plans':
      return 'Slip-up plans';
    case 'review':
      return 'Habit Card';
  }
}

/** What each step asks: the Four Laws, or their inversion for a habit to break (§3). */
export const STEP_PROMPTS: Record<StepId, Record<HabitKind, string>> = {
  identity: {
    build: 'Who do you want to become? Every action you take is a vote for that person.',
    break: 'Who do you want to become? Breaking this habit is a vote for that person.',
  },
  basics: { build: 'Name the habit.', break: 'Name the habit to break.' },
  obvious: {
    build: 'Make it obvious: decide exactly when and where, and set up a cue you can’t miss.',
    break: 'Make it invisible: how will you remove or hide the cue?',
  },
  attractive: {
    build: 'Make it attractive: pair it with something you enjoy. Optional, one idea is enough.',
    break: 'Make it unattractive: list the real costs, and the benefit of avoiding it.',
  },
  easy: {
    build: 'Make it easy: start with a 2-minute version, and remove friction.',
    break: 'Make it difficult: add friction or a commitment device.',
  },
  satisfying: {
    build: 'Make it satisfying: reward yourself straight away. Optional, one idea is enough.',
    break: 'Make it unsatisfying: what immediate cost or accountability will you add?',
  },
  schedule: {
    build: 'How often, and what does “done” look like?',
    break: 'Which days does it apply to?',
  },
  plans: {
    build: 'What could get in the way? Plan your response in advance.',
    break: 'What could get in the way? Plan your response in advance.',
  },
  review: {
    build: 'Your whole design at a glance. Save it when it reads right.',
    break: 'Your whole design at a glance. Save it when it reads right.',
  },
};

/* ---------- Defaults and conversions ---------- */

export function emptyValues(today: LocalDate): DesignerValues {
  return DesignerValuesSchema.parse({
    identity: { mode: 'none', identityId: '', statement: '', why: '', goal: '' },
    frictionReducers: [{ value: '' }],
    startDate: today,
    days: [1, 3, 5],
    timesPerWeek: '3',
  });
}

/** The form for editing a saved habit. */
export function valuesFromHabit(habit: Habit): DesignerValues {
  const { obvious, attractive, easy, satisfying } = habit.design;
  const schedule = habit.schedule;
  const measure = habit.measure;
  return DesignerValuesSchema.parse({
    identity: {
      mode: habit.identityId ? 'existing' : 'none',
      identityId: habit.identityId ?? '',
      statement: '',
      why: '',
      goal: '',
    },
    kind: habit.kind,
    name: habit.name,
    icon: habit.icon ?? '',
    color: habit.color,
    intention: {
      behavior: obvious.implementationIntention?.behavior ?? '',
      time: obvious.implementationIntention?.time ?? '',
      location: obvious.implementationIntention?.location ?? '',
    },
    stack: {
      afterHabitId: obvious.habitStack?.afterHabitId ?? '',
      anchor: obvious.habitStack?.anchor ?? '',
    },
    environmentCue: obvious.environmentCue ?? '',
    temptationBundle: attractive.temptationBundle ?? '',
    reframe: attractive.reframe ?? '',
    motivationRitual: attractive.motivationRitual ?? '',
    culture: attractive.culture ?? '',
    twoMinuteVersion: easy.twoMinuteVersion ?? '',
    frictionReducers: (easy.frictionReducers.length > 0 ? easy.frictionReducers : ['']).map(
      (value) => ({ value }),
    ),
    commitmentDevice: easy.commitmentDevice ?? '',
    immediateReward: satisfying.immediateReward ?? '',
    accountabilityPartner: satisfying.accountabilityPartner ?? '',
    scheduleType: schedule.type,
    days: schedule.type === 'specificDays' ? schedule.days : [1, 3, 5],
    timesPerWeek: schedule.type === 'timesPerWeek' ? String(schedule.times) : '3',
    measureType: measure.type,
    countTarget: measure.type === 'count' ? String(measure.target) : '',
    countUnit: measure.type === 'count' ? measure.unit : '',
    durationMinutes: measure.type === 'duration' ? String(measure.targetMinutes) : '',
    startDate: habit.startDate,
    fullVersion: habit.fullVersion ?? '',
  });
}

/**
 * The form after choosing a library template: its whole design replaces the habit's fields, while
 * the identity, start date and drafted if-then plans stay as the person had them.
 */
export function valuesFromTemplate(
  template: LibraryTemplate,
  current: DesignerValues,
): DesignerValues {
  const { obvious, attractive, easy, satisfying } = template.design;
  const { schedule, measure } = template;
  return DesignerValuesSchema.parse({
    ...current,
    kind: template.kind,
    template: '',
    name: template.name,
    icon: template.icon,
    color: template.color,
    intention: {
      behavior: obvious?.implementationIntention?.behavior ?? '',
      time: obvious?.implementationIntention?.time ?? '',
      location: obvious?.implementationIntention?.location ?? '',
    },
    stack: { afterHabitId: '', anchor: obvious?.habitStack?.anchor ?? '' },
    environmentCue: obvious?.environmentCue ?? '',
    temptationBundle: attractive?.temptationBundle ?? '',
    reframe: attractive?.reframe ?? '',
    motivationRitual: attractive?.motivationRitual ?? '',
    culture: attractive?.culture ?? '',
    twoMinuteVersion: easy?.twoMinuteVersion ?? '',
    frictionReducers: (easy?.frictionReducers?.length ? easy.frictionReducers : ['']).map(
      (value) => ({ value }),
    ),
    commitmentDevice: easy?.commitmentDevice ?? '',
    immediateReward: satisfying?.immediateReward ?? '',
    accountabilityPartner: satisfying?.accountabilityPartner ?? '',
    scheduleType: schedule.type,
    days: schedule.type === 'specificDays' ? schedule.days : [1, 3, 5],
    timesPerWeek: schedule.type === 'timesPerWeek' ? String(schedule.times) : '3',
    measureType: measure.type,
    countTarget: measure.type === 'count' ? String(measure.target) : '',
    countUnit: measure.type === 'count' ? measure.unit : '',
    durationMinutes: measure.type === 'duration' ? String(measure.targetMinutes) : '',
    fullVersion: template.fullVersion ?? '',
  });
}

/** "" → NaN, so the schema answers "Set a target number" rather than accepting 0. */
const toNumber = (value: string) => (value.trim() === '' ? Number.NaN : Number(value));

function scheduleOf(values: DesignerValues): Schedule {
  switch (values.scheduleType) {
    case 'daily':
      return { type: 'daily' };
    case 'specificDays':
      return { type: 'specificDays', days: values.days as Weekday[] };
    case 'timesPerWeek':
      return { type: 'timesPerWeek', times: toNumber(values.timesPerWeek) };
  }
}

function measureOf(values: DesignerValues): Measure {
  // A habit to break is tracked as clean days.
  if (values.kind === 'break') return { type: 'check' };
  switch (values.measureType) {
    case 'check':
      return { type: 'check' };
    case 'count':
      return { type: 'count', target: toNumber(values.countTarget), unit: values.countUnit };
    case 'duration':
      return { type: 'duration', targetMinutes: toNumber(values.durationMinutes) };
  }
}

const anyFilled = (...values: string[]) => values.some((value) => value.trim() !== '');

/**
 * The habit as the API expects it, possibly still invalid (the schema says what's missing).
 * Fields a habit to break doesn't use (intention, stack, 2-minute version, ritual) are left out,
 * so switching from build to break never saves hidden leftovers.
 */
export function toHabitInput(values: DesignerValues, identityId: string | null): unknown {
  const build = values.kind === 'build';
  const { behavior, time, location } = values.intention;
  return {
    identityId,
    kind: values.kind,
    name: values.name,
    icon: values.icon || null,
    color: values.color,
    fullVersion: build ? values.fullVersion : null,
    design: {
      obvious: {
        implementationIntention:
          build && anyFilled(behavior, time, location) ? { behavior, time, location } : undefined,
        habitStack:
          build && anyFilled(values.stack.anchor)
            ? { afterHabitId: values.stack.afterHabitId || undefined, anchor: values.stack.anchor }
            : undefined,
        environmentCue: values.environmentCue,
      },
      attractive: {
        temptationBundle: values.temptationBundle,
        reframe: values.reframe,
        motivationRitual: build ? values.motivationRitual : undefined,
        culture: values.culture,
      },
      easy: {
        twoMinuteVersion: build ? values.twoMinuteVersion : undefined,
        frictionReducers: values.frictionReducers.map((item) => item.value),
        commitmentDevice: values.commitmentDevice,
      },
      satisfying: {
        immediateReward: values.immediateReward,
        accountabilityPartner: values.accountabilityPartner,
      },
    },
    schedule: scheduleOf(values),
    measure: measureOf(values),
    startDate: values.startDate,
  };
}

/** The identity the habit links to: picked, about to be created, or none. */
export function chosenIdentityId(values: DesignerValues, newIdentityId: string): string | null {
  switch (values.identity.mode) {
    case 'existing':
      return values.identity.identityId || null;
    case 'new':
      return anyFilled(values.identity.statement) ? newIdentityId : null;
    case 'none':
      return null;
  }
}

/* ---------- Validation ---------- */

export interface FieldIssue {
  field: DesignerField;
  message: string;
}

/** API paths → form fields. The longest matching prefix wins. */
const FIELD_FOR_PATH: readonly [string, DesignerField][] = [
  ['identityId', 'identity.identityId'],
  ['kind', 'kind'],
  ['name', 'name'],
  ['icon', 'icon'],
  ['color', 'color'],
  ['design.obvious.implementationIntention.behavior', 'intention.behavior'],
  ['design.obvious.implementationIntention.time', 'intention.time'],
  ['design.obvious.implementationIntention.location', 'intention.location'],
  ['design.obvious.habitStack.afterHabitId', 'stack.afterHabitId'],
  ['design.obvious.habitStack', 'stack.anchor'],
  ['design.obvious.environmentCue', 'environmentCue'],
  ['design.attractive.temptationBundle', 'temptationBundle'],
  ['design.attractive.reframe', 'reframe'],
  ['design.attractive.motivationRitual', 'motivationRitual'],
  ['design.attractive.culture', 'culture'],
  ['design.easy.twoMinuteVersion', 'twoMinuteVersion'],
  ['design.easy.frictionReducers', 'frictionReducers'],
  ['design.easy.commitmentDevice', 'commitmentDevice'],
  ['design.satisfying.immediateReward', 'immediateReward'],
  ['design.satisfying.accountabilityPartner', 'accountabilityPartner'],
  ['schedule.days', 'days'],
  ['schedule.times', 'timesPerWeek'],
  ['schedule', 'scheduleType'],
  ['measure.target', 'countTarget'],
  ['measure.unit', 'countUnit'],
  ['measure.targetMinutes', 'durationMinutes'],
  ['measure', 'measureType'],
  ['startDate', 'startDate'],
  ['fullVersion', 'fullVersion'],
];

/** The form field for an API error path (also used for the server's `details[].path`). */
export function fieldForPath(path: string): DesignerField | undefined {
  let best: [string, DesignerField] | undefined;
  for (const entry of FIELD_FOR_PATH) {
    const [prefix] = entry;
    if (
      (path === prefix || path.startsWith(`${prefix}.`)) &&
      prefix.length > (best?.[0].length ?? -1)
    ) {
      best = entry;
    }
  }
  return best?.[1];
}

export interface ValidationContext {
  today: LocalDate;
  /** Editing a habit that has already started: its start date can't change (and isn't checked). */
  startDateLocked?: boolean;
}

/** Every problem in the form, one message per field (the first), each on its field. */
export function designerIssues(values: DesignerValues, context: ValidationContext): FieldIssue[] {
  const issues: FieldIssue[] = [];
  const add = (field: DesignerField | undefined, message: string) => {
    if (field && !issues.some((issue) => issue.field === field)) issues.push({ field, message });
  };

  if (values.identity.mode === 'existing' && !values.identity.identityId) {
    add('identity.identityId', 'Pick one of your identities, or skip this step');
  }
  if (values.identity.mode === 'new') {
    const identity = IdentityInputSchema.safeParse(values.identity);
    for (const issue of identity.error?.issues ?? []) {
      add(`identity.${String(issue.path[0])}` as DesignerField, issue.message);
    }
  }

  const input = toHabitInput(values, null);
  const result = HabitInputSchema.safeParse(input);
  for (const issue of result.error?.issues ?? []) {
    add(fieldForPath(issue.path.join('.')), issue.message);
  }
  // The design rules also run on their own: the schema skips them when the shape is invalid.
  for (const issue of habitDesignIssues(input as Parameters<typeof habitDesignIssues>[0])) {
    add(fieldForPath(issue.path.join('.')), issue.message);
  }

  if (
    !context.startDateLocked &&
    values.startDate &&
    compareLocalDates(values.startDate, context.today) < 0
  ) {
    add('startDate', START_DATE_IN_PAST);
  }
  return issues.sort(
    (a, b) => STEP_IDS.indexOf(stepOfField(a.field)) - STEP_IDS.indexOf(stepOfField(b.field)),
  );
}

/** The problems a step must fix before moving on. */
export const stepIssues = (step: StepId, issues: readonly FieldIssue[]) =>
  issues.filter((issue) => stepOfField(issue.field) === step);

/* ---------- Saving ---------- */

/** The validated habit to save, or the problems to fix first. */
export function parseHabit(
  values: DesignerValues,
  identityId: string | null,
  context: ValidationContext,
): { input: HabitInput; issues: [] } | { input?: undefined; issues: FieldIssue[] } {
  const issues = designerIssues(values, context);
  const parsed = HabitInputSchema.safeParse(toHabitInput(values, identityId));
  if (issues.length > 0) return { issues };
  if (!parsed.success) {
    // Only the identity link differs from what designerIssues checked.
    return {
      issues: parsed.error.issues.map((issue) => ({
        field: fieldForPath(issue.path.join('.')) ?? 'identity.identityId',
        message: issue.message,
      })),
    };
  }
  return { input: parsed.data, issues: [] };
}

const EDITABLE_FIELDS = [
  'identityId',
  'name',
  'icon',
  'color',
  'fullVersion',
  'design',
  'schedule',
  'measure',
  'startDate',
] as const satisfies readonly (keyof HabitChanges)[];

/**
 * What an edit changes, field by field, so a PATCH sends only those (and "keep my changes" after
 * a conflict only re-applies what this device changed).
 */
export function habitChangesFrom(habit: Habit, input: HabitInput): HabitChanges {
  const before = habitInputOf(habit);
  const changes: Record<string, unknown> = {};
  for (const field of EDITABLE_FIELDS) {
    if (!sameValue(before[field] ?? null, input[field] ?? null))
      changes[field] = input[field] ?? null;
  }
  return changes;
}
