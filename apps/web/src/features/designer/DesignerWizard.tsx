import {
  type DesignerPrefill,
  type Habit,
  habitCardText,
  type HabitCardSource,
  type HabitInput,
  hasNotStarted,
  hasPrefill,
  type Identity,
  IdentityInputSchema,
  exceedsNewHabitLimit,
  NEW_HABIT_LIMIT,
  isDue,
  type LocalDate,
  type ScorecardItem,
  type Weekday,
} from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { type MouseEvent, useEffect, useMemo, useState } from 'react';
import { type FieldErrors, FormProvider, type Resolver, useForm, useWatch } from 'react-hook-form';
import { deviceToday, useDesignerActions } from '../../api/designer';
import { useHabitPlans, usePlannerActions } from '../../api/slip-ups';
import { ActionSheet } from '../../components/ActionSheet';
import { FlowLayout } from '../../components/FlowLayout';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';
import { CloseIcon, TrashIcon } from '../../components/icons';
import { SuccessOverlay } from '../../components/motion/SuccessOverlay';
import { useSuccessAnimation } from '../../components/motion/useSuccessAnimation';
import { Notice } from '../../components/Notice';
import { PEEK_PX, PeekPanel } from '../../components/PeekPanel';
import { StepFlow } from '../../components/StepFlow';
import { useAppNavigate } from '../../lib/useAppNavigate';
import { SM_UP, useMediaQuery } from '../../lib/useMediaQuery';
import { highlightOnToday } from '../tracker/highlight';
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
import { habitSectionUrl } from './habit-sections';

export interface DesignerWizardProps {
  /** The flow's title ("New habit", "Edit “Read”"). */
  title: string;
  /** Where × goes: Habits, or the habit's page. */
  closeTo: string;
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
  /** A first launch (`?welcome=1`): the very first habit, with a short welcome on the first step. */
  welcome?: boolean;
  /** The Scorecard's + and = behaviours in the day's order, offered as stack anchors (SC-5). */
  scorecard?: readonly ScorecardItem[];
  /** A new habit's starting point from a link (`?kind=break&name=…`, Designer §10). */
  prefill?: DesignerPrefill;
  /** Called once the prefill has been applied or explicitly dropped, so the link's query
   * parameters can be cleared (otherwise a reload re-asks or re-applies it). */
  onPrefillConsumed?: () => void;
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

/**
 * The wizard as it opens without a draft. With `withPrefill`, a link's `kind`/`name`/`anchor`/
 * `cue` (Designer §10) are applied and the wizard starts on Basics, skipping Identity.
 */
function freshDraft(
  props: DesignerWizardProps,
  today: LocalDate,
  withPrefill: boolean,
): DesignerDraft {
  const values = props.habit ? valuesFromHabit(props.habit) : emptyValues(today);
  const prefill = withPrefill && !props.habit ? props.prefill : undefined;
  const applyPrefill = Boolean(prefill && hasPrefill(prefill));
  const active = props.identities.filter((identity) => identity.status === 'active');
  if (!props.habit) {
    const preset = active.find((identity) => identity.id === props.initialIdentityId) ?? active[0];
    values.identity = preset
      ? { ...values.identity, mode: 'existing', identityId: preset.id }
      : {
          ...values.identity,
          // A prefill skips the Identity step, so defaulting to a *new* identity (with no
          // statement typed) would fail validation, invisibly, at Save. Without one to link,
          // leave identity out instead; the usual flow still defaults to 'new' to nudge it.
          mode: applyPrefill ? 'none' : 'new',
        };
  }
  if (applyPrefill && prefill) {
    if (prefill.kind) values.kind = prefill.kind;
    if (prefill.name) values.name = prefill.name;
    if (prefill.anchor) values.stack = { ...values.stack, anchor: prefill.anchor };
    if (prefill.cue) values.environmentCue = prefill.cue;
  }
  const step: StepId = props.initialStep ?? (props.habit || applyPrefill ? 'basics' : 'identity');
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

/** Is a new habit on Today, the day it's created? Due today, by its schedule and start date. */
const dueToday = (input: HabitInput, today: LocalDate) =>
  isDue(
    {
      id: '',
      kind: input.kind,
      startDate: input.startDate,
      schedule: input.schedule,
      scheduleHistory: [],
      pausePeriods: [],
    },
    today,
  );

/** Where a saved design goes next. */
interface Finish {
  to: string;
  state?: unknown;
  replace?: boolean;
  /** A new habit due today: Today highlights it. */
  highlight?: string;
}

/**
 * The Habit Designer wizard (docs/modules/01-habit-designer.md §3), a full-screen flow
 * (docs/08-mobile-app-experience.md §4.6): Identity → Basics → the Four Laws → Schedule →
 * (Slip-up plans) → Habit Card. Each step is validated before moving on, with the same shared
 * rules the API applies; a live Habit Card shows the design as it grows (a peek at the bottom on
 * phones). × asks before leaving a draft, which stays on the device either way. A new habit's save
 * plays a short success animation, then Today opens with the habit highlighted (or its page, if
 * it isn't due today).
 */
export function DesignerWizard(props: DesignerWizardProps) {
  const { habit, identities, habits, weekStartsOn, userId, title, closeTo } = props;
  const mode = habit ? 'edit' : 'new';
  const navigate = useAppNavigate();
  const actions = useDesignerActions();
  const planner = usePlannerActions();
  const savedPlans = useHabitPlans(habit?.id).data;
  const today = useMemo(() => deviceToday(), []);
  const draftKey = designerDraftKey(userId, habit?.id);
  // `fresh` never carries a link's prefill: it's the true blank (or habit-based) design, so
  // "Start over" always returns to it, even after a draft was kept over an incoming prefill.
  const [fresh] = useState(() => freshDraft(props, today, false));
  const [freshPrefilled] = useState(() => freshDraft(props, today, true));
  const [{ draft, restored }] = useState(() => {
    const saved = loadDesignerDraft(draftKey);
    return saved ? { draft: saved, restored: true } : { draft: freshPrefilled, restored: false };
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
  // A link that prefills the design, while an unsaved draft exists: ask which one to keep.
  const [confirmPrefill, setConfirmPrefill] = useState(
    () => restored && !habit && props.prefill !== undefined && hasPrefill(props.prefill),
  );
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [saveProblem, setSaveProblem] = useState<string>();
  /** Saved: where it goes once the success animation has played. */
  const [finish, setFinish] = useState<Finish>();
  const celebrate = useSuccessAnimation();
  const wide = useMediaQuery(SM_UP);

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

  // A prefill with no conflicting draft is applied right away (no confirmPrefill to answer): tell
  // the page to drop it from the URL, so a reload doesn't ask again for a decision already made.
  useEffect(() => {
    if (!restored && !habit && props.prefill && hasPrefill(props.prefill)) {
      props.onPrefillConsumed?.();
    }
    // Only for how this wizard opened; a later prop change (e.g. the URL being cleared) must not
    // re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const goOn = ({ to, state, replace, highlight }: Finish) => {
    if (highlight) highlightOnToday(highlight);
    void navigate(to, { state, replace });
  };

  // × with a draft asks first (it stays on the device either way); without one it just leaves.
  const hasDraft = draftContent({ step, values }) !== draftContent(fresh);
  const askBeforeLeaving = (event: MouseEvent<HTMLAnchorElement>) => {
    if (finish) {
      event.preventDefault();
    } else if (hasDraft) {
      event.preventDefault();
      setConfirmLeave(true);
    }
  };
  const leave = (discard: boolean) => {
    setConfirmLeave(false);
    if (discard) removeDesignerDraft(draftKey);
    void navigate(closeTo);
  };

  const resetTo = (target: DesignerDraft) => {
    removeDesignerDraft(draftKey);
    form.reset(target.values);
    setMeta({
      baseVersion: target.baseVersion,
      original: target.original,
      newIdentityId: target.newIdentityId,
    });
    setShowRestored(false);
    setReached(target.reached);
    setStep(target.step);
  };

  // Always the true blank (or habit-based) design, never a link's prefill: "Start over" undoes
  // the draft, not a choice already made about an incoming link (see resetTo(freshPrefilled)).
  const startOver = () => resetTo(fresh);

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
      // Today, with the habit highlighted (the flow is done: back doesn't reopen it). A habit that
      // isn't due today wouldn't be there: its page, as before.
      const next: Finish = dueToday(result.input, today)
        ? { to: '/', replace: true, highlight: id }
        : { to: habitSectionUrl(id, 'design'), state: { saved: 'created' } };
      if (celebrate) setFinish(next);
      else goOn(next);
      return;
    }
    // Only what changed on this device since editing started (not what another device changed).
    const changes = habitChangesFrom(meta.original ?? habit, result.input);
    if (Object.keys(changes).length > 0) {
      actions.updateHabit(habit, changes, meta.baseVersion ?? habit.version);
    }
    // Its page's Design, where the Habit Card shows the change.
    void navigate(habitSectionUrl(habit.id, 'design'), {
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
  // Soft guidance (Designer rule 9): never a block, just a gentle word before a fourth new habit.
  const crowded = mode === 'new' && exceedsNewHabitLimit(habits, today);
  const versionMoved =
    showRestored && habit && meta.baseVersion !== undefined && meta.baseVersion !== habit.version;

  const steps = STEP_IDS.map((id) => ({ id, title: stepTitle(id, kind) }));
  const preview = (
    <HabitCard card={card} color={values.color} variant="preview" label="Habit Card preview" />
  );

  return (
    <FlowLayout title={title} closeTo={closeTo} onClose={askBeforeLeaving}>
      <FormProvider {...form}>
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

        {props.welcome && !habit && step === 'identity' && (
          <Notice tone="info">
            <span className="font-medium">Let’s set up your first habit.</span> Start with who you
            want to become, then make one small habit that votes for it. It takes about two minutes,
            and you can change everything later.
          </Notice>
        )}

        {crowded && (
          <Notice tone="warning">
            You already have {NEW_HABIT_LIMIT} habits in their first two weeks. Small changes stick
            best when you add them one at a time, so consider letting these settle first. You can
            still save this one, or give it a later start date.
          </Notice>
        )}

        <StepFlow
          label="Designer steps"
          steps={steps}
          step={step}
          reached={reached}
          onSelectStep={goTo}
          description={STEP_PROMPTS[step][kind]}
          onNext={() => (step === 'review' ? save() : void next())}
          nextLabel={step === 'review' ? (habit ? 'Save changes' : 'Save habit') : 'Next'}
          onBack={() => goTo(STEP_IDS[index - 1] ?? 'identity')}
          footer={saveProblem && <Notice tone="warning">{saveProblem}</Notice>}
          finishing={finish !== undefined}
        >
          <StepContent
            step={step}
            mode={mode}
            habit={habit}
            identities={identities}
            stackable={stackable}
            scorecard={props.scorecard ?? []}
            weekStartsOn={weekStartsOn}
            today={today}
            startDateLocked={startDateLocked}
          />
          {step === 'review' && (
            <HabitCard card={card} color={values.color} variant="preview" label="Your Habit Card" />
          )}
        </StepFlow>

        {/* The design so far: on a phone a peek above the buttons (drag it up), else below. */}
        {step !== 'review' &&
          (wide ? (
            <div>
              <h2 className="mb-2 text-sm font-semibold text-ink-muted">Habit Card preview</h2>
              {preview}
            </div>
          ) : (
            <>
              <div aria-hidden="true" style={{ height: PEEK_PX }} />
              <PeekPanel label="Preview" summary={card.heading}>
                {preview}
              </PeekPanel>
            </>
          ))}
      </FormProvider>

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
        {confirmPrefill && (
          <ActionSheet
            key="prefill"
            title="Replace your draft?"
            description="You have an unsaved draft. Starting from this behaviour discards it."
            actions={[
              {
                label: 'Discard draft',
                icon: <TrashIcon />,
                destructive: true,
                onSelect: () => {
                  setConfirmPrefill(false);
                  // The link's own fresh start, not the generic "Start over" (which must stay
                  // prefill-free even if this draft is later discarded too).
                  resetTo(freshPrefilled);
                  props.onPrefillConsumed?.();
                },
              },
            ]}
            cancelLabel="Keep my draft"
            onClose={() => {
              setConfirmPrefill(false);
              // Keeping the draft drops the prefill for good: it must not come back from the
              // URL on a reload, nor from a later "Start over".
              props.onPrefillConsumed?.();
            }}
          />
        )}
        {confirmLeave && (
          <ActionSheet
            key="leave"
            title="Leave the Designer?"
            description="Your draft stays on this device: open the Designer again to carry on."
            actions={[
              {
                label: 'Leave',
                detail: 'Keep the draft for later',
                icon: <CloseIcon />,
                onSelect: () => leave(false),
              },
              {
                label: 'Discard draft',
                icon: <TrashIcon />,
                destructive: true,
                onSelect: () => leave(true),
              },
            ]}
            cancelLabel="Keep designing"
            onClose={() => setConfirmLeave(false)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {finish && (
          <SuccessOverlay
            key="saved"
            title="Habit saved"
            detail={card.heading}
            discClassName={HABIT_COLOR_CLASSES[values.color].swatch}
            onDone={() => goOn(finish)}
          />
        )}
      </AnimatePresence>
    </FlowLayout>
  );
}
