import {
  type Habit,
  habitCardText,
  type HabitCardSource,
  hasNotStarted,
  type Identity,
  IdentityInputSchema,
  type LocalDate,
  type Weekday,
} from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type FieldErrors, FormProvider, type Resolver, useForm, useWatch } from 'react-hook-form';
import { deviceToday, useDesignerActions } from '../../api/designer';
import { useHabitPlans, usePlannerActions } from '../../api/slip-ups';
import { ActionBar } from '../../components/ActionBar';
import { ActionSheet } from '../../components/ActionSheet';
import { Button } from '../../components/Button';
import { TrashIcon } from '../../components/icons';
import { Notice } from '../../components/Notice';
import { useAppNavigate } from '../../lib/useAppNavigate';
import {
  chosenIdentityId,
  type DesignerValues,
  designerIssues,
  emptyValues,
  type FieldIssue,
  habitChangesFrom,
  parseHabit,
  STEP_IDS,
  STEP_PROMPTS,
  type StepId,
  stepIssues,
  stepOfField,
  stepTitle,
  toHabitInput,
  type ValidationContext,
  valuesFromHabit,
} from './designer-form';
import {
  type DesignerDraft,
  designerDraftKey,
  loadDesignerDraft,
  removeDesignerDraft,
  saveDesignerDraft,
} from './designer-draft';
import { StepContent } from './DesignerSteps';
import { HabitCard } from './HabitCard';

export interface DesignerWizardProps {
  userId: string;
  identities: readonly Identity[];
  /** All the user's habits (for habit stacking). */
  habits: readonly Habit[];
  weekStartsOn: Weekday;
  /** Edit this habit. Without it, a new habit is designed. */
  habit?: Habit;
  /** Preselect this identity for a new habit (`/habits/new?identity=…`). */
  initialIdentityId?: string;
  /** Open on this step (`?step=obvious`, e.g. from the slip-up diagnostic later). */
  initialStep?: StepId;
}

/**
 * The friction list is a field array: react-hook-form keeps its own message at `.root`, set with
 * setError (a resolver error on the array itself is dropped).
 */
const LIST_FIELD = 'frictionReducers';
// react-hook-form's types don't list `.root` paths of arrays, though setError supports them.
const LIST_ROOT = 'frictionReducers.root' as 'frictionReducers';

/** Puts each issue on its field, in react-hook-form's nested error shape. */
function toFieldErrors(issues: readonly FieldIssue[]): FieldErrors<DesignerValues> {
  const errors: FieldErrors<DesignerValues> & Record<string, unknown> = {};
  for (const { field, message } of issues) {
    if (field === LIST_FIELD) continue;
    const parts = field.split('.');
    let node = errors;
    for (const part of parts.slice(0, -1)) node = (node[part] ??= {}) as Record<string, unknown>;
    node[parts.at(-1)!] = { type: 'validate', message };
  }
  return errors;
}

/** Validation for react-hook-form, from the shared schemas (see designer-form.ts). */
const resolver: Resolver<DesignerValues, ValidationContext> = (values, context) => {
  const issues = designerIssues(values, context ?? { today: deviceToday() });
  return issues.length === 0
    ? { values, errors: {} }
    : { values: {}, errors: toFieldErrors(issues) };
};

/** The wizard as it opens without a draft. */
function freshDraft(props: DesignerWizardProps, today: LocalDate): DesignerDraft {
  const values = props.habit ? valuesFromHabit(props.habit) : emptyValues(today);
  const active = props.identities.filter((identity) => identity.status === 'active');
  if (!props.habit) {
    const preset = active.find((identity) => identity.id === props.initialIdentityId) ?? active[0];
    values.identity = preset
      ? { ...values.identity, mode: 'existing', identityId: preset.id }
      : { ...values.identity, mode: 'new' };
  }
  const step: StepId = props.initialStep ?? (props.habit ? 'basics' : 'identity');
  return {
    v: 1,
    step,
    values,
    reached: props.habit ? STEP_IDS.length - 1 : STEP_IDS.indexOf(step),
    baseVersion: props.habit?.version,
    original: props.habit,
    newIdentityId: crypto.randomUUID(),
  };
}

/** What makes a draft worth keeping: anything that differs from a fresh wizard. */
const draftContent = (draft: Pick<DesignerDraft, 'step' | 'values'>) =>
  JSON.stringify([draft.step, draft.values]);

/**
 * The Habit Designer wizard (docs/modules/01-habit-designer.md §3): Identity → Basics → the Four
 * Laws → Schedule → (Slip-up plans) → Habit Card. Each step is validated before moving on, with
 * the same shared rules the API applies; a live Habit Card shows the design as it grows.
 */
export function DesignerWizard(props: DesignerWizardProps) {
  const { habit, identities, habits, weekStartsOn, userId } = props;
  const mode = habit ? 'edit' : 'new';
  const navigate = useAppNavigate();
  const actions = useDesignerActions();
  const planner = usePlannerActions();
  const savedPlans = useHabitPlans(habit?.id).data;
  const today = useMemo(() => deviceToday(), []);
  const draftKey = designerDraftKey(userId, habit?.id);
  const [fresh] = useState(() => freshDraft(props, today));
  const [{ draft, restored }] = useState(() => {
    const saved = loadDesignerDraft(draftKey);
    return saved ? { draft: saved, restored: true } : { draft: fresh, restored: false };
  });
  /** The If-Match version of an edit, and the id of an identity created with the habit. */
  const [meta, setMeta] = useState({
    baseVersion: draft.baseVersion,
    original: draft.original ?? habit,
    newIdentityId: draft.newIdentityId,
  });
  // A link to a step (`?step=easy`, e.g. from the slip-up diagnostic) wins over the draft's.
  const [step, setStep] = useState<StepId>(props.initialStep ?? draft.step);
  const [reached, setReached] = useState(draft.reached);
  const [showRestored, setShowRestored] = useState(restored);
  const [confirmStartOver, setConfirmStartOver] = useState(false);
  const [saveProblem, setSaveProblem] = useState<string>();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  const startDateLocked = habit ? !hasNotStarted(habit, today) : false;
  const context = useMemo(() => ({ today, startDateLocked }), [today, startDateLocked]);
  const form = useForm<DesignerValues, ValidationContext>({
    defaultValues: draft.values,
    resolver,
    context,
    mode: 'onChange',
    reValidateMode: 'onChange',
  });
  const values = useWatch({ control: form.control }) as DesignerValues;

  // Keep the draft on the device as the user types or moves between steps. A wizard that is back
  // to how it opens has no draft.
  useEffect(() => {
    if (draftContent({ step, values }) === draftContent(fresh)) {
      removeDesignerDraft(draftKey);
      return;
    }
    saveDesignerDraft(draftKey, {
      step,
      values,
      reached,
      baseVersion: meta.baseVersion,
      original: meta.original,
      newIdentityId: meta.newIdentityId,
    });
  }, [draftKey, meta, fresh, reached, step, values]);

  // Moving to another step: bring the screen reader (and keyboard) to its heading.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // On a phone the step list scrolls sideways: keep the current step in view.
    document
      .querySelector('[aria-current="step"]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'center' });
    headingRef.current?.focus();
    window.scrollTo?.({ top: 0 });
  }, [step]);

  const index = STEP_IDS.indexOf(step);
  const kind = values.kind ?? 'build';
  const stackable = habits.filter((h) => h.status !== 'archived' && h.id !== habit?.id);

  const goTo = (next: StepId) => {
    setSaveProblem(undefined);
    setStep(next);
    setReached((value) => Math.max(value, STEP_IDS.indexOf(next)));
  };

  /** Shows the issues on their fields (and focuses the first). */
  const showIssues = async (issues: readonly FieldIssue[]) => {
    const fields = issues.map((issue) => issue.field).filter((field) => field !== LIST_FIELD);
    if (fields.length > 0) await form.trigger(fields, { shouldFocus: true });
    const list = issues.find((issue) => issue.field === LIST_FIELD);
    if (list) form.setError(LIST_ROOT, { type: 'validate', message: list.message });
  };

  const next = async () => {
    const issues = stepIssues(step, designerIssues(form.getValues(), context));
    if (issues.length > 0) {
      await showIssues(issues);
      return;
    }
    goTo(STEP_IDS[index + 1] ?? 'review');
  };

  // The list's rule spans two steps (hide the cue OR add friction): clear its message once met.
  const listError = form.formState.errors.frictionReducers?.root?.message;
  useEffect(() => {
    if (!listError) return;
    if (!designerIssues(values, context).some((issue) => issue.field === LIST_FIELD)) {
      form.clearErrors(LIST_ROOT);
    }
  }, [context, form, listError, values]);

  const startOver = () => {
    removeDesignerDraft(draftKey);
    form.reset(fresh.values);
    setMeta({
      baseVersion: fresh.baseVersion,
      original: fresh.original,
      newIdentityId: fresh.newIdentityId,
    });
    setShowRestored(false);
    setReached(fresh.reached);
    setStep(fresh.step);
  };

  const save = () => {
    const current = form.getValues();
    const newIdentityId = meta.newIdentityId ?? crypto.randomUUID();
    const identityId = chosenIdentityId(current, newIdentityId);
    const result = parseHabit(current, identityId, context);
    if (!result.input) {
      const first = result.issues[0];
      if (first) {
        const target = stepOfField(first.field);
        setStep(target);
        setSaveProblem('Something still needs your attention on this step.');
        // After the step renders, so its fields exist to show (and focus) the messages.
        setTimeout(() => void showIssues(stepIssues(target, result.issues)));
      }
      return;
    }

    if (current.identity.mode === 'new' && identityId) {
      actions.createIdentity(IdentityInputSchema.parse(current.identity), identityId);
    }
    removeDesignerDraft(draftKey);

    if (!habit) {
      const id = actions.createHabit(result.input);
      // Queued after the habit, so they're sent once it exists.
      for (const { id: planId, ...plan } of current.plans) {
        planner.createPlan({ habitId: id, ...plan, active: true }, planId);
      }
      void navigate(`/habits/${id}`, { state: { saved: 'created' } });
      return;
    }
    // Only what changed on this device since editing started (not what another device changed).
    const changes = habitChangesFrom(meta.original ?? habit, result.input);
    if (Object.keys(changes).length > 0) {
      actions.updateHabit(habit, changes, meta.baseVersion ?? habit.version);
    }
    void navigate(`/habits/${habit.id}`, {
      state: { saved: Object.keys(changes).length > 0 ? 'updated' : 'unchanged' },
    });
  };

  const identityStatement =
    values.identity?.mode === 'existing'
      ? identities.find((identity) => identity.id === values.identity.identityId)?.statement
      : values.identity?.mode === 'new'
        ? values.identity.statement
        : undefined;
  const stackedAfter = habits.find(
    (h) => h.id === values.stack?.afterHabitId && h.status !== 'archived',
  );
  const card = habitCardText(
    { ...(toHabitInput(values, null) as HabitCardSource), level: habit?.level ?? 1 },
    {
      identityStatement,
      stackedAfterName: stackedAfter?.name,
      weekStartsOn,
      plans: habit ? (savedPlans ?? []) : values.plans,
    },
  );
  const versionMoved =
    showRestored && habit && meta.baseVersion !== undefined && meta.baseVersion !== habit.version;

  return (
    <FormProvider {...form}>
      <div className="space-y-6">
        {showRestored && (
          <Notice tone="info">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <span>
                We restored your unsaved draft.
                {versionMoved && ' This habit was changed on another device since you started.'}
              </span>
              <button
                type="button"
                onClick={() => setConfirmStartOver(true)}
                className="press font-medium text-brand underline underline-offset-4"
              >
                Start over
              </button>
            </div>
          </Notice>
        )}

        <nav aria-label="Designer steps">
          <p className="mb-2 text-sm text-ink-muted">
            Step {index + 1} of {STEP_IDS.length}
          </p>
          <div
            className="mb-3 h-1.5 overflow-hidden rounded-full bg-surface-muted"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full bg-brand transition-all"
              style={{ width: `${((index + 1) / STEP_IDS.length) * 100}%` }}
            />
          </div>
          <ol className="-mx-1 flex gap-1 overflow-x-auto pb-1">
            {STEP_IDS.map((id, i) => {
              const current = id === step;
              const reachable = i <= reached;
              return (
                <li key={id} className="shrink-0">
                  <button
                    type="button"
                    disabled={!reachable}
                    aria-current={current ? 'step' : undefined}
                    onClick={() => goTo(id)}
                    className={`press min-h-11 rounded-full px-3 text-xs font-medium whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 ${
                      current ? 'bg-brand text-on-brand' : 'text-ink-muted hover:bg-surface-muted'
                    }`}
                  >
                    {i + 1}. {stepTitle(id, kind)}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (step === 'review') save();
            else void next();
          }}
          className="space-y-6"
        >
          <section
            aria-labelledby="designer-step-heading"
            className="space-y-5 rounded-2xl border border-line bg-surface p-5 md:p-6"
          >
            <div>
              <h2
                id="designer-step-heading"
                ref={headingRef}
                tabIndex={-1}
                className="text-lg font-semibold outline-none"
              >
                {stepTitle(step, kind)}
              </h2>
              <p className="mt-1 text-sm text-ink-muted">{STEP_PROMPTS[step][kind]}</p>
            </div>
            <StepContent
              step={step}
              mode={mode}
              habit={habit}
              identities={identities}
              stackable={stackable}
              weekStartsOn={weekStartsOn}
              today={today}
              startDateLocked={startDateLocked}
            />
            {step === 'review' && (
              <HabitCard
                card={card}
                color={values.color}
                variant="preview"
                label="Your Habit Card"
              />
            )}
          </section>

          {saveProblem && <Notice tone="warning">{saveProblem}</Notice>}

          <ActionBar>
            <Button
              variant="ghost"
              disabled={index === 0}
              onClick={() => goTo(STEP_IDS[index - 1] ?? 'identity')}
            >
              Back
            </Button>
            <Button type="submit">
              {step === 'review' ? (habit ? 'Save changes' : 'Save habit') : 'Next'}
            </Button>
          </ActionBar>
        </form>

        {step !== 'review' && (
          <div>
            <h2 className="mb-2 text-sm font-semibold text-ink-muted">Habit Card preview</h2>
            <HabitCard
              card={card}
              color={values.color}
              variant="preview"
              label="Habit Card preview"
            />
          </div>
        )}
      </div>

      <AnimatePresence>
        {confirmStartOver && (
          <ActionSheet
            key="start-over"
            title="Start over?"
            description="The changes in your unsaved draft are discarded, and the design starts again."
            actions={[
              {
                label: 'Discard draft',
                icon: <TrashIcon />,
                destructive: true,
                onSelect: () => {
                  setConfirmStartOver(false);
                  startOver();
                },
              },
            ]}
            onClose={() => setConfirmStartOver(false)}
          />
        )}
      </AnimatePresence>
    </FormProvider>
  );
}
