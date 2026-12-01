import {
  type Habit,
  type HabitKind,
  type Identity,
  type ScorecardItem,
  ifThenSentence,
  suggestedThenResponse,
  type Weekday,
} from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { useState } from 'react';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { Button } from '../../components/Button';
import { ChoiceGroup } from '../../components/ChoiceGroup';
import { TextField } from '../../components/TextField';
import { ObstaclePlanForm } from '../slip-ups/ObstaclePlanForm';
import { ObstaclePlanList } from '../slip-ups/ObstaclePlanList';
import { CATEGORY_LABELS } from '../slip-ups/planner-text';
import { type DesignerValues, type StepId, valuesFromTemplate } from './designer-form';
import {
  ColorPicker,
  DesignTextField,
  FrictionList,
  HabitStackPicker,
  IconPicker,
  IntentionInput,
  MeasurePicker,
  SchedulePicker,
} from './fields';
import { templatesFor } from './suggestions';
import { TemplateLibrarySheet } from './TemplateLibrarySheet';

interface StepContentProps {
  step: StepId;
  mode: 'new' | 'edit';
  /** The habit being edited (its plans are changed directly). */
  habit?: Habit;
  identities: readonly Identity[];
  /** Habits this one can be stacked after (active, not itself). */
  stackable: readonly Habit[];
  scorecard: readonly ScorecardItem[];
  weekStartsOn: Weekday;
  today: string;
  startDateLocked: boolean;
}

export function StepContent(props: StepContentProps) {
  const { control } = useFormContext<DesignerValues>();
  const kind = useWatch({ control, name: 'kind' });
  const build = kind === 'build';

  switch (props.step) {
    case 'identity':
      return <IdentityStep identities={props.identities} />;
    case 'basics':
      return <BasicsStep mode={props.mode} />;
    case 'obvious':
      return build ? (
        <>
          <IntentionInput required />
          <HabitStackPicker habits={props.stackable} scorecard={props.scorecard} />
          <DesignTextField
            name="environmentCue"
            label="Visible cue (optional)"
            hint="What will you set up so you see it at the right moment?"
            suggestions="environmentCue"
          />
        </>
      ) : (
        <DesignTextField
          name="environmentCue"
          label="Hide the cue"
          hint="Remove what triggers it from your surroundings. This, or adding friction later, is required."
          suggestions="environmentCue"
        />
      );
    case 'attractive':
      return build ? (
        <>
          <DesignTextField
            name="temptationBundle"
            label="Temptation bundle"
            hint="Only do something you want while doing this habit."
            suggestions="temptationBundle"
          />
          <DesignTextField
            name="reframe"
            label="Reframe: I get to…"
            hint="Highlight the benefit instead of the effort."
            suggestions="reframe"
          />
          <DesignTextField
            name="motivationRitual"
            label="Motivation ritual"
            hint="Something you enjoy right before, so you look forward to it."
            suggestions="motivationRitual"
          />
          <DesignTextField
            name="culture"
            label="Culture"
            hint="People for whom this habit is normal."
            suggestions="culture"
          />
        </>
      ) : (
        <>
          <DesignTextField
            name="temptationBundle"
            label="The real costs"
            hint="What does this habit really cost you?"
            suggestions="temptationBundle"
          />
          <DesignTextField
            name="reframe"
            label="The benefit of avoiding it"
            suggestions="reframe"
          />
          <DesignTextField
            name="culture"
            label="People who help you avoid it"
            suggestions="culture"
          />
        </>
      );
    case 'easy':
      return build ? (
        <>
          <DesignTextField
            name="twoMinuteVersion"
            label="2-minute version"
            hint="The habit made so small you can always do it, even on a bad day. It always counts."
            suggestions="twoMinuteVersion"
            maxLength={120}
            required
          />
          <FrictionList
            label="Friction reducers"
            hint="Prepare the environment so the habit is the easy option."
          />
          <DesignTextField
            name="commitmentDevice"
            label="Commitment device (optional)"
            hint="A choice now that locks in the behaviour later."
            suggestions="commitmentDevice"
          />
        </>
      ) : (
        <>
          <FrictionList
            label="Friction added"
            hint="More steps, more time, out of reach. This, or hiding the cue, is required."
          />
          <DesignTextField
            name="commitmentDevice"
            label="Commitment device"
            hint="Something that makes the habit hard or impossible in the moment."
            suggestions="commitmentDevice"
          />
        </>
      );
    case 'satisfying':
      return build ? (
        <>
          <DesignTextField
            name="immediateReward"
            label="Immediate reward"
            hint="What you get straight after. Ticking it off counts too."
            suggestions="immediateReward"
          />
          <DesignTextField
            name="accountabilityPartner"
            label="Accountability partner (optional)"
            suggestions="accountabilityPartner"
            maxLength={120}
          />
        </>
      ) : (
        <>
          <DesignTextField
            name="immediateReward"
            label="Immediate cost"
            hint="A small, immediate price for doing it."
            suggestions="immediateReward"
          />
          <DesignTextField
            name="accountabilityPartner"
            label="Accountability partner"
            suggestions="accountabilityPartner"
            maxLength={120}
          />
        </>
      );
    case 'schedule':
      return (
        <ScheduleStep
          kind={kind}
          weekStartsOn={props.weekStartsOn}
          today={props.today}
          startDateLocked={props.startDateLocked}
        />
      );
    case 'plans':
      return props.habit ? (
        <>
          <p className="text-sm text-ink-muted">
            Changes to plans save straight away, even if you leave the rest of the design as it is.
          </p>
          <ObstaclePlanList habit={props.habit} />
        </>
      ) : (
        <DraftPlans kind={kind} />
      );
    case 'review':
      return null;
  }
}

const IDENTITY_MODE_LABELS = {
  existing: 'One of my identities',
  new: 'A new identity',
  none: 'Skip for now',
} as const;

function IdentityStep({ identities }: { identities: readonly Identity[] }) {
  const { control, setValue, formState } = useFormContext<DesignerValues>();
  const mode = useWatch({ control, name: 'identity.mode' });
  const active = identities.filter((identity) => identity.status === 'active');
  const options = (['existing', 'new', 'none'] as const)
    .filter((value) => value !== 'existing' || active.length > 0)
    .map((value) => ({ value, label: IDENTITY_MODE_LABELS[value] }));
  const pickError = formState.errors.identity?.identityId?.message;

  return (
    <>
      <Controller
        control={control}
        name="identity.mode"
        render={({ field }) => (
          <ChoiceGroup
            legend="This habit votes for…"
            value={field.value}
            options={options}
            onChange={(value) => {
              field.onChange(value);
              if (value === 'existing' && active[0]) {
                setValue('identity.identityId', active[0].id);
              }
            }}
          />
        )}
      />
      {mode === 'existing' && (
        <Controller
          control={control}
          name="identity.identityId"
          render={({ field }) => (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-sm font-medium">Your identities</legend>
              {active.map((identity) => (
                <label
                  key={identity.id}
                  className="press flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-line px-3 py-2 has-checked:border-brand has-checked:bg-brand-soft"
                >
                  <input
                    type="radio"
                    name={field.name}
                    checked={field.value === identity.id}
                    onChange={() => field.onChange(identity.id)}
                    className="size-4 accent-brand"
                  />
                  <span className="text-sm font-medium">{identity.statement}</span>
                </label>
              ))}
              {pickError && <p className="text-sm text-danger">{pickError}</p>}
            </fieldset>
          )}
        />
      )}
      {mode === 'new' && (
        <>
          <DesignTextField
            name="identity.statement"
            label="Identity statement"
            placeholder="e.g. I am someone who moves every day"
            suggestions="identity"
            required
          />
          <DesignTextField
            name="identity.why"
            label="Why it matters (optional)"
            hint="The deeper reason, or what it leads to."
            multiline
            maxLength={500}
          />
          <DesignTextField
            name="identity.goal"
            label="A goal for context (optional)"
            placeholder="e.g. Run a 10K in March"
          />
        </>
      )}
      {mode === 'none' && (
        <p className="text-sm text-ink-muted">
          You can link an identity later. Habits stick best when they’re part of who you are.
        </p>
      )}
    </>
  );
}

const KIND_OPTIONS = [
  { value: 'build', label: 'Build a habit' },
  { value: 'break', label: 'Break a habit' },
] as const;

function BasicsStep({ mode }: { mode: 'new' | 'edit' }) {
  const { control, setValue, getValues } = useFormContext<DesignerValues>();
  const [kind, template] = useWatch({ control, name: ['kind', 'template'] });
  const [libraryOpen, setLibraryOpen] = useState(0);

  return (
    <>
      <Controller
        control={control}
        name="kind"
        render={({ field }) => (
          <div className="flex flex-col gap-1.5">
            <ChoiceGroup
              legend="Build or break?"
              value={field.value}
              options={KIND_OPTIONS}
              onChange={(value) => {
                field.onChange(value);
                setValue('template', '');
              }}
              disabled={mode === 'edit'}
            />
            <p className="text-xs text-ink-muted">
              {mode === 'edit'
                ? 'To switch between build and break, design a new habit: past check-ins would change meaning.'
                : kind === 'build'
                  ? 'Every law is a prompt to make the habit easier to do.'
                  : 'Every law is inverted: invisible, unattractive, difficult, unsatisfying.'}
            </p>
          </div>
        )}
      />
      {mode === 'new' && (
        <div className="flex flex-col gap-1.5">
          <p className="text-sm font-medium">Start from a common habit (optional)</p>
          <div className="flex flex-wrap gap-2">
            {templatesFor(kind).map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={template === item.id}
                onClick={() => {
                  setValue('template', item.id);
                  setValue('name', item.name, { shouldDirty: true });
                  setValue('icon', item.icon);
                  if (item.time && !getValues('intention.time')) {
                    setValue('intention.time', item.time);
                  }
                }}
                className="min-h-11 rounded-full border border-line px-3 text-sm hover:bg-surface-muted aria-pressed:border-brand aria-pressed:bg-brand-soft aria-pressed:text-brand-strong"
              >
                <span aria-hidden="true">{item.icon}</span> {item.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-ink-muted">Its examples then show first in every step.</p>
          <Button variant="secondary" onClick={() => setLibraryOpen((n) => n + 1)}>
            Browse the template library
          </Button>
        </div>
      )}
      <AnimatePresence>
        {libraryOpen % 2 === 1 && (
          <TemplateLibrarySheet
            key={libraryOpen}
            onClose={() => setLibraryOpen((n) => n + 1)}
            onChoose={(item) => {
              const next = valuesFromTemplate(item, getValues());
              for (const [key, value] of Object.entries(next)) {
                setValue(key as keyof DesignerValues, value as never, { shouldDirty: true });
              }
              setLibraryOpen((n) => n + 1);
            }}
          />
        )}
      </AnimatePresence>
      <DesignTextField
        name="name"
        label={kind === 'build' ? 'Habit name' : 'Habit to break'}
        placeholder={kind === 'build' ? 'e.g. Morning run' : 'e.g. No phone in bed'}
        maxLength={60}
        required
      />
      <IconPicker />
      <ColorPicker />
    </>
  );
}

function ScheduleStep({
  kind,
  weekStartsOn,
  today,
  startDateLocked,
}: {
  kind: HabitKind;
  weekStartsOn: Weekday;
  today: string;
  startDateLocked: boolean;
}) {
  const { register, formState } = useFormContext<DesignerValues>();
  return (
    <>
      <SchedulePicker weekStartsOn={weekStartsOn} />
      <MeasurePicker kind={kind} />
      <TextField
        label="Start date"
        type="date"
        min={startDateLocked ? undefined : today}
        // readOnly, not disabled: react-hook-form leaves disabled inputs out of the values.
        readOnly={startDateLocked}
        error={formState.errors.startDate?.message}
        hint={
          startDateLocked
            ? 'The habit has started, so its start date stays. Schedule changes apply from today.'
            : 'No days are due before it.'
        }
        className="max-w-56"
        {...register('startDate')}
      />
      {kind === 'build' && (
        <DesignTextField
          name="fullVersion"
          label="Full version (optional)"
          hint="What “done” looks like at your current level. The 2-minute version always counts too."
          suggestions="fullVersion"
        />
      )}
    </>
  );
}

/**
 * Step 7 for a new habit (docs/modules/01-habit-designer.md §3): 1–3 if-then plans, drafted with
 * the habit and created right after it.
 */
function DraftPlans({ kind }: { kind: HabitKind }) {
  const { control, setValue, getValues } = useFormContext<DesignerValues>();
  const [plans, twoMinuteVersion, environmentCue, friction] = useWatch({
    control,
    name: ['plans', 'twoMinuteVersion', 'environmentCue', 'frictionReducers'],
  });
  const [adding, setAdding] = useState(false);
  const suggestedThen = suggestedThenResponse({
    kind,
    design: {
      obvious: { environmentCue },
      easy: { twoMinuteVersion, frictionReducers: friction.map((item) => item.value) },
    },
  });
  const showForm = adding || plans.length === 0;

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-ink-muted">
        Optional, but it helps: people who plan for obstacles follow through far more often. One to
        three plans is plenty.
      </p>
      {plans.length > 0 && (
        <ul aria-label="Your if-then plans" className="divide-y divide-line">
          {plans.map((plan) => (
            <li key={plan.id} className="flex items-start justify-between gap-3 py-3 first:pt-0">
              <div>
                <p className="font-medium">{ifThenSentence(plan)}</p>
                <p className="text-xs text-ink-muted">{CATEGORY_LABELS[plan.category]}</p>
              </div>
              <Button
                variant="ghost"
                aria-label={`Remove: ${ifThenSentence(plan)}`}
                onClick={() =>
                  setValue(
                    'plans',
                    getValues('plans').filter((p) => p.id !== plan.id),
                    { shouldDirty: true },
                  )
                }
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      {showForm ? (
        <ObstaclePlanForm
          // A fresh form for each plan.
          key={plans.length}
          kind={kind}
          suggestedThen={suggestedThen}
          submitLabel="Add plan"
          onSubmit={(draft) => {
            setValue('plans', [...getValues('plans'), { id: crypto.randomUUID(), ...draft }], {
              shouldDirty: true,
            });
            setAdding(false);
          }}
          onCancel={plans.length > 0 ? () => setAdding(false) : undefined}
        />
      ) : (
        <div>
          <Button variant="secondary" onClick={() => setAdding(true)}>
            Add another plan
          </Button>
        </div>
      )}
    </div>
  );
}
