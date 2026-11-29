import {
  type Habit,
  ifThenSentence,
  type Law,
  LAW_TITLES,
  LAWS,
  type LocalDate,
  MISSING_RECOVERY_ACTION,
  MISSING_WHAT_HAPPENED,
  NewPlanSchema,
  type ObstaclePlan,
  PLAN_TEXT_MAX,
  type PlanOutcome,
  RECOVERY_ACTION_MAX,
  recoveryActionSuggestion,
  type SlipCategory,
  suggestedThenResponse,
  WHAT_HAPPENED_MAX,
} from '@habit/shared';
import { type ReactNode, useId, useRef, useState } from 'react';
import { usePlannerActions } from '../../api/slip-ups';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { ActionBar } from '../../components/ActionBar';
import { Notice } from '../../components/Notice';
import { TextAreaField } from '../../components/TextAreaField';
import { TextField } from '../../components/TextField';
import { CategoryChips } from './ObstaclePlanForm';
import { designerStepUrl, LAW_QUESTIONS, OUTCOME_LABELS } from './planner-text';

const STEPS = ['What happened?', 'Did a plan apply?', 'Which law was weakest?', 'Your next step'];

type UsedOutcome = Exclude<PlanOutcome, 'no-plan'>;
const OUTCOME_OPTIONS = (Object.keys(OUTCOME_LABELS) as UsedOutcome[]).map((value) => ({
  value,
  label: OUTCOME_LABELS[value],
}));

const NO_PLAN = 'none';

export interface SlipUpFlowProps {
  habit: Habit;
  /** The day it happened. */
  date: LocalDate;
  today: LocalDate;
  /** The habit's plans (active ones are offered). */
  plans: readonly ObstaclePlan[];
  /** Called when the user is done (after the confirmation) or cancels. */
  onClose: () => void;
}

/**
 * The slip-up flow (docs/modules/03-slip-up-planner.md §3.2), in 4 short steps: what happened →
 * did a plan apply → which law was weakest (optional) → the recovery action, with "Save as a new
 * if-then plan". Logged in one go (offline too), then a short confirmation links to the weakest
 * law's step in the Designer. Facts, not blame.
 */
export function SlipUpFlow({ habit, date, today, plans, onClose }: SlipUpFlowProps) {
  const actions = usePlannerActions();
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [category, setCategory] = useState<SlipCategory>();
  const [whatHappened, setWhatHappened] = useState('');
  const [planId, setPlanId] = useState<string>(NO_PLAN);
  const [outcome, setOutcome] = useState<UsedOutcome>();
  const [law, setLaw] = useState<Law | null>(null);
  const [recoveryAction, setRecoveryAction] = useState(() =>
    recoveryActionSuggestion(habit, { slipDate: date, today }),
  );
  const [savePlan, setSavePlan] = useState(false);
  const [newIf, setNewIf] = useState('');
  const [newThen, setNewThen] = useState(() => suggestedThenResponse(habit));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState<{ law: Law | null; planSaved: boolean }>();

  const active = plans.filter((plan) => plan.active);
  // Plans for the same kind of obstacle first (§3.2 step 2).
  const offered = [
    ...active.filter((plan) => plan.category === category),
    ...active.filter((plan) => plan.category !== category),
  ];

  const goTo = (next: number) => {
    setErrors({});
    setStep(next);
    setTimeout(() => heading.current?.focus());
  };

  const checkStep = (): Record<string, string> => {
    const problems: Record<string, string> = {};
    if (step === 0) {
      if (!category) problems['category'] = 'Pick what got in the way';
      if (!whatHappened.trim()) problems['whatHappened'] = MISSING_WHAT_HAPPENED;
    }
    if (step === 1 && planId !== NO_PLAN && !outcome) {
      problems['outcome'] = 'Say how the plan went';
    }
    if (step === 3) {
      if (!recoveryAction.trim()) problems['recoveryAction'] = MISSING_RECOVERY_ACTION;
      if (savePlan) {
        const parsed = NewPlanSchema.safeParse({
          id: crypto.randomUUID(),
          category: category ?? 'other',
          ifTrigger: newIf,
          thenResponse: newThen,
        });
        for (const issue of parsed.error?.issues ?? []) {
          problems[`new.${String(issue.path[0])}`] ??= issue.message;
        }
      }
    }
    return problems;
  };

  const next = () => {
    const problems = checkStep();
    if (Object.keys(problems).length > 0) {
      setErrors(problems);
      return;
    }
    if (step < STEPS.length - 1) {
      // Saving the slip as a plan starts from what happened.
      if (step === 0 && !newIf) setNewIf(lowerFirst(whatHappened.trim()));
      goTo(step + 1);
      return;
    }
    const usedPlan = planId !== NO_PLAN;
    const result = actions.logSlipUp(
      habit,
      {
        habitId: habit.id,
        date,
        category: category!,
        whatHappened,
        obstaclePlanId: usedPlan ? planId : null,
        planOutcome: usedPlan ? outcome! : 'no-plan',
        lawToStrengthen: law,
        recoveryAction,
        newPlan: savePlan
          ? {
              id: crypto.randomUUID(),
              category: category!,
              ifTrigger: newIf,
              thenResponse: newThen,
            }
          : null,
      },
      { today, plans },
    );
    if (!result.ok) {
      setErrors({ form: result.issues[0]?.message ?? 'That couldn’t be logged.' });
      return;
    }
    setDone({ law, planSaved: savePlan });
    setTimeout(() => heading.current?.focus());
  };

  if (done) {
    return (
      <section aria-labelledby={headingId} className="flex flex-col gap-4">
        <h3 id={headingId} ref={heading} tabIndex={-1} className="font-semibold outline-none">
          Logged. Every slip makes the system stronger.
        </h3>
        <p className="text-sm">
          Your next step: <span className="font-medium">{recoveryAction.trim()}</span>
        </p>
        {done.planSaved && (
          <p className="text-sm text-ink-muted">Saved as a new if-then plan for next time.</p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {done.law && habit.status !== 'archived' && (
            <ButtonLink variant="secondary" to={designerStepUrl(habit.id, done.law)}>
              Strengthen “{LAW_TITLES[habit.kind][done.law]}” in the Designer
            </ButtonLink>
          )}
          <Button onClick={onClose}>Done</Button>
        </div>
      </section>
    );
  }

  return (
    <form
      noValidate
      aria-labelledby={headingId}
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        next();
      }}
    >
      <div>
        <p className="text-xs text-ink-muted">
          Step {step + 1} of {STEPS.length}
        </p>
        <h3 id={headingId} ref={heading} tabIndex={-1} className="font-semibold outline-none">
          {STEPS[step]}
        </h3>
      </div>

      {step === 0 && (
        <>
          <p className="text-sm text-ink-muted">Facts, not blame.</p>
          <div>
            <CategoryChips legend="What got in the way?" value={category} onChange={setCategory} />
            <FieldError message={errors['category']} />
          </div>
          <TextField
            label="What happened"
            value={whatHappened}
            maxLength={WHAT_HAPPENED_MAX}
            placeholder="Got home late and went straight to bed"
            error={errors['whatHappened']}
            onChange={(event) => setWhatHappened(event.target.value)}
          />
        </>
      )}

      {step === 1 && (
        <>
          {offered.length === 0 ? (
            <p className="text-sm text-ink-muted">
              No if-then plans for this habit yet. You can save one at the last step.
            </p>
          ) : (
            <ChoiceGroupList
              legend="Which plan applied?"
              value={planId}
              options={[
                ...offered.map((plan) => ({ value: plan.id, label: ifThenSentence(plan) })),
                { value: NO_PLAN, label: 'No plan covered this' },
              ]}
              onChange={(value) => {
                setPlanId(value);
                if (value === NO_PLAN) setOutcome(undefined);
              }}
            />
          )}
          {planId !== NO_PLAN && (
            <div>
              <ChoiceGroupList
                legend="How did it go?"
                value={outcome}
                options={OUTCOME_OPTIONS}
                onChange={setOutcome}
              />
              <FieldError message={errors['outcome']} />
            </div>
          )}
        </>
      )}

      {step === 2 && (
        <>
          <p className="text-sm text-ink-muted">
            Optional. Fix the design, not your willpower: which of these was the weak spot?
          </p>
          <ChoiceGroupList
            legend="The weakest law"
            value={law ?? 'none'}
            options={[
              ...LAWS.map((value) => ({
                value,
                label: `${LAW_TITLES[habit.kind][value]}: ${LAW_QUESTIONS[habit.kind][value]}`,
              })),
              { value: 'none' as const, label: 'Not sure, skip this' },
            ]}
            onChange={(value) => setLaw(value === 'none' ? null : value)}
          />
          {law && (
            <p className="text-sm text-ink-muted">
              After saving, you can strengthen “{LAW_TITLES[habit.kind][law]}” in the Designer.
            </p>
          )}
        </>
      )}

      {step === 3 && (
        <>
          <TextAreaField
            label="Recovery action"
            value={recoveryAction}
            maxLength={RECOVERY_ACTION_MAX}
            rows={2}
            error={errors['recoveryAction']}
            hint="Never miss twice: when, and how small, will you show up next?"
            onChange={(event) => setRecoveryAction(event.target.value)}
          />
          <label className="press flex min-h-11 items-center gap-3 text-sm font-medium">
            <input
              type="checkbox"
              checked={savePlan}
              onChange={(event) => setSavePlan(event.target.checked)}
              className="size-5 accent-brand"
            />
            Save as a new if-then plan
          </label>
          {savePlan && (
            <div className="flex flex-col gap-3 rounded-xl border border-line p-4">
              <TextField
                label="If…"
                value={newIf}
                maxLength={PLAN_TEXT_MAX}
                error={errors['new.ifTrigger']}
                onChange={(event) => setNewIf(event.target.value)}
              />
              <TextField
                label="then I will…"
                value={newThen}
                maxLength={PLAN_TEXT_MAX}
                error={errors['new.thenResponse']}
                onChange={(event) => setNewThen(event.target.value)}
              />
            </div>
          )}
        </>
      )}

      {errors['form'] && <Notice tone="warning">{errors['form']}</Notice>}

      <ActionBar>
        <Button variant="ghost" onClick={step === 0 ? onClose : () => goTo(step - 1)}>
          {step === 0 ? 'Cancel' : 'Back'}
        </Button>
        <Button type="submit">{step === STEPS.length - 1 ? 'Save' : 'Next'}</Button>
      </ActionBar>
    </form>
  );
}

const lowerFirst = (text: string) =>
  /^[A-Z][a-z]/.test(text) ? text[0]!.toLowerCase() + text.slice(1) : text;

function FieldError({ message }: { message: string | undefined }): ReactNode {
  return message ? <p className="mt-1.5 text-sm text-danger">{message}</p> : null;
}

/** Radio options stacked one per line (long labels, like whole plans). */
function ChoiceGroupList<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T | undefined;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="press flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-line px-4 py-2 text-sm has-checked:border-brand has-checked:bg-brand-soft has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
        >
          <input
            type="radio"
            name={name}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="size-4 shrink-0 accent-brand"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}
