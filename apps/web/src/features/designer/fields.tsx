import {
  FRICTION_REDUCERS_MAX,
  HABIT_COLORS,
  type Habit,
  type HabitKind,
  type ScorecardItem,
  type Weekday,
} from '@habit/shared';
import { useId, useMemo, useState } from 'react';
import { Controller, get, useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import { Button } from '../../components/Button';
import { ChoiceGroup } from '../../components/ChoiceGroup';
import { GridPicker } from '../../components/GridPicker';
import { HABIT_COLOR_CLASSES, HABIT_COLOR_LABELS } from '../../components/habit-colors';
import { SelectField } from '../../components/SelectField';
import { TextAreaField } from '../../components/TextAreaField';
import { TextField } from '../../components/TextField';
import { weekdayNames } from '../../lib/format';
import type { DesignerField, DesignerValues } from './designer-form';
import { type SuggestionField, suggestionsFor } from './suggestions';

/*
 * Inputs of the Designer wizard. Each one reads and writes the wizard's form (react-hook-form
 * context), shows its validation message, and offers examples from the suggestions library.
 */

function useFieldError(name: DesignerField): string | undefined {
  const { formState } = useFormContext<DesignerValues>();
  return get<typeof formState.errors, { message?: string } | undefined>(formState.errors, name)
    ?.message;
}

/** Examples under a field. Tapping one fills it in, ready to edit (HD-10). */
export function Suggestions({
  examples,
  onPick,
}: {
  examples: readonly string[];
  onPick: (example: string) => void;
}) {
  if (examples.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-ink-muted">Examples:</span>
      {examples.map((example) => (
        <button
          key={example}
          type="button"
          onClick={() => onPick(example)}
          aria-label={`Use example: ${example}`}
          className="press min-h-11 rounded-full border border-line px-3 text-left text-xs text-ink hover:bg-surface-muted"
        >
          {example}
        </button>
      ))}
    </div>
  );
}

/** Which examples to show: the starting template's first, for the habit's kind. */
function useExamples(field: SuggestionField | undefined): string[] {
  const { control } = useFormContext<DesignerValues>();
  const [kind, template] = useWatch({ control, name: ['kind', 'template'] });
  return useMemo(
    () => (field ? suggestionsFor(field, kind, template) : []),
    [field, kind, template],
  );
}

interface DesignTextFieldProps {
  name: DesignerField;
  label: string;
  hint?: string;
  placeholder?: string;
  suggestions?: SuggestionField;
  multiline?: boolean;
  maxLength?: number;
  type?: string;
  required?: boolean;
}

/** A text input of the design, with its examples. */
export function DesignTextField({
  name,
  label,
  hint,
  placeholder,
  suggestions,
  multiline = false,
  maxLength = 200,
  type = 'text',
  required,
}: DesignTextFieldProps) {
  const { register, setValue, setFocus } = useFormContext<DesignerValues>();
  const error = useFieldError(name);
  const examples = useExamples(suggestions);
  const field = register(name);
  const pick = (example: string) => {
    setValue(name, example, { shouldDirty: true });
    setFocus(name);
  };
  const common = { label, hint, error, placeholder, maxLength, 'aria-required': required };

  return (
    <div className="flex flex-col gap-2">
      {multiline ? (
        <TextAreaField {...common} {...field} />
      ) : (
        <TextField {...common} type={type} {...field} />
      )}
      <Suggestions examples={examples} onPick={pick} />
    </div>
  );
}

/** "I will [behavior] at [time] in [location]" as three linked inputs (HD-4). */
export function IntentionInput({ required }: { required: boolean }) {
  return (
    <fieldset className="flex flex-col gap-4 rounded-xl border border-line p-4">
      <legend className="px-1 text-sm font-semibold">
        Implementation intention{required ? '' : ' (optional)'}
      </legend>
      <p className="-mt-1 text-sm text-ink-muted">
        I will <em>[behavior]</em> at <em>[time]</em> in <em>[location]</em>. A specific plan beats
        motivation.
      </p>
      <DesignTextField
        name="intention.behavior"
        label="I will…"
        placeholder="e.g. run 2 km"
        suggestions="behavior"
        maxLength={120}
        required={required}
      />
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr]">
        <DesignTextField name="intention.time" label="At" type="time" required={required} />
        <DesignTextField
          name="intention.location"
          label="In"
          placeholder="e.g. the park"
          suggestions="location"
          maxLength={80}
          required={required}
        />
      </div>
    </fieldset>
  );
}

/** "After [current habit], I will [new habit]": another habit of yours, or your own words (HD-5). */
export function HabitStackPicker({
  habits,
  scorecard = [],
}: {
  habits: readonly Habit[];
  /** The Scorecard's + and = behaviours in the day's order (SC-5). */
  scorecard?: readonly ScorecardItem[];
}) {
  const { control, setValue } = useFormContext<DesignerValues>();
  const afterHabitId = useWatch({ control, name: 'stack.afterHabitId' });
  const linked = habits.some((habit) => habit.id === afterHabitId) ? afterHabitId : '';
  // Copying a Scorecard behaviour links nothing: track which one by its id locally instead, so
  // the select reflects the actual choice (a select stuck at value="" fires change on every
  // arrow key, since React resets it to the placeholder before the next key is read).
  const [pickedScorecardId, setPickedScorecardId] = useState('');
  const anchor = useWatch({ control, name: 'stack.anchor' });
  const pickedBehavior = scorecard.find((item) => item.id === pickedScorecardId)?.behavior;
  const scorecardValue =
    pickedBehavior !== undefined && pickedBehavior === anchor ? pickedScorecardId : '';

  return (
    <fieldset className="flex flex-col gap-4 rounded-xl border border-line p-4">
      <legend className="px-1 text-sm font-semibold">Habit stacking (optional)</legend>
      <p className="-mt-1 text-sm text-ink-muted">
        Anchor the new habit to something you already do every day.
      </p>
      {habits.length > 0 && (
        <SelectField
          label="Stack it after"
          value={linked}
          onChange={(event) => {
            const habit = habits.find((h) => h.id === event.target.value);
            setValue('stack.afterHabitId', habit?.id ?? '', { shouldDirty: true });
            if (habit) setValue('stack.anchor', habit.name, { shouldDirty: true });
          }}
        >
          <option value="">Something I already do (type it below)</option>
          {habits.map((habit) => (
            <option key={habit.id} value={habit.id}>
              {[habit.icon, habit.name].filter(Boolean).join(' ')}
            </option>
          ))}
        </SelectField>
      )}
      {scorecard.length > 0 && (
        <SelectField
          label="Or start from your Scorecard"
          value={scorecardValue}
          onChange={(event) => {
            const id = event.target.value;
            const behavior = scorecard.find((item) => item.id === id)?.behavior;
            if (!behavior) return;
            setPickedScorecardId(id);
            // Copied as text, ready to reword: nothing links back to the Scorecard.
            setValue('stack.afterHabitId', '', { shouldDirty: true });
            setValue('stack.anchor', behavior, { shouldDirty: true });
          }}
        >
          <option value="">Pick something you already do</option>
          {scorecard.map((item) => (
            <option key={item.id} value={item.id}>
              {item.timeOfDay ? `${item.timeOfDay} · ${item.behavior}` : item.behavior}
            </option>
          ))}
        </SelectField>
      )}
      <DesignTextField
        name="stack.anchor"
        label="After I…"
        placeholder="e.g. pour my morning coffee"
        suggestions="anchor"
        maxLength={120}
      />
    </fieldset>
  );
}

/** Friction reducers (or, for a habit to break, friction added): a short list. */
export function FrictionList({ label, hint }: { label: string; hint: string }) {
  const { control, register, getValues, setValue } = useFormContext<DesignerValues>();
  const { fields, append, remove } = useFieldArray({ control, name: 'frictionReducers' });
  const { formState } = useFormContext<DesignerValues>();
  const error = formState.errors.frictionReducers?.root?.message;
  const examples = useExamples('frictionReducers');
  const legendId = useId();
  const errorId = useId();

  const pick = (example: string) => {
    const empty = getValues('frictionReducers').findIndex((item) => item.value.trim() === '');
    if (empty >= 0) setValue(`frictionReducers.${empty}.value`, example, { shouldDirty: true });
    else if (fields.length < FRICTION_REDUCERS_MAX) append({ value: example });
  };

  return (
    <fieldset
      aria-labelledby={legendId}
      aria-describedby={error ? errorId : undefined}
      className="flex flex-col gap-3"
    >
      <legend id={legendId} className="text-sm font-medium">
        {label}
      </legend>
      <p className="-mt-1 text-xs text-ink-muted">{hint}</p>
      <ul className="flex flex-col gap-2">
        {fields.map((item, index) => (
          <li key={item.id} className="flex items-center gap-2">
            <input
              aria-label={`${label} ${index + 1}`}
              maxLength={200}
              className="min-h-11 flex-1 rounded-lg border border-line bg-surface px-3 text-base text-ink"
              {...register(`frictionReducers.${index}.value`)}
            />
            <Button
              variant="ghost"
              aria-label={`Remove ${label.toLowerCase()} ${index + 1}`}
              onClick={() => remove(index)}
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
      {fields.length < FRICTION_REDUCERS_MAX && (
        <Button variant="secondary" className="self-start" onClick={() => append({ value: '' })}>
          Add another
        </Button>
      )}
      {error && (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      )}
      <Suggestions examples={examples} onPick={pick} />
    </fieldset>
  );
}

const SCHEDULE_OPTIONS = [
  { value: 'daily', label: 'Every day' },
  { value: 'specificDays', label: 'Specific days' },
  { value: 'timesPerWeek', label: 'Times per week' },
] as const;

/** Daily, specific weekdays, or X times a week (HD-7). */
export function SchedulePicker({ weekStartsOn }: { weekStartsOn: Weekday }) {
  const { control, register } = useFormContext<DesignerValues>();
  const scheduleType = useWatch({ control, name: 'scheduleType' });
  const daysError = useFieldError('days');
  const timesError = useFieldError('timesPerWeek');
  const names = useMemo(() => weekdayNames(), []);
  const order = Array.from({ length: 7 }, (_, i) => ((weekStartsOn + i) % 7) as Weekday);
  const daysErrorId = useId();

  return (
    <div className="flex flex-col gap-4">
      <Controller
        control={control}
        name="scheduleType"
        render={({ field }) => (
          <ChoiceGroup
            legend="How often?"
            value={field.value}
            options={SCHEDULE_OPTIONS}
            onChange={field.onChange}
          />
        )}
      />
      {scheduleType === 'specificDays' && (
        <Controller
          control={control}
          name="days"
          render={({ field }) => (
            <fieldset aria-describedby={daysError ? daysErrorId : undefined}>
              <legend className="mb-1.5 text-sm font-medium">On these days</legend>
              <div className="flex flex-wrap gap-2">
                {order.map((day) => (
                  <label
                    key={day}
                    className="press relative inline-flex size-11 cursor-pointer items-center justify-center rounded-full border border-line bg-surface text-sm font-medium has-checked:border-brand has-checked:bg-brand has-checked:text-on-brand has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand"
                  >
                    <input
                      type="checkbox"
                      className="absolute inset-0 cursor-pointer appearance-none opacity-0"
                      checked={field.value.includes(day)}
                      onChange={(event) =>
                        field.onChange(
                          event.target.checked
                            ? [...field.value, day]
                            : field.value.filter((d) => d !== day),
                        )
                      }
                      aria-label={names[day]}
                    />
                    <span aria-hidden="true">{names[day]!.slice(0, 3)}</span>
                  </label>
                ))}
              </div>
              {daysError && (
                <p id={daysErrorId} className="mt-1.5 text-sm text-danger">
                  {daysError}
                </p>
              )}
            </fieldset>
          )}
        />
      )}
      {scheduleType === 'timesPerWeek' && (
        <TextField
          label="Times per week"
          type="number"
          inputMode="numeric"
          min={1}
          max={7}
          className="max-w-40"
          error={timesError}
          hint="Any days you like. Success is measured per week."
          {...register('timesPerWeek')}
        />
      )}
    </div>
  );
}

const MEASURE_OPTIONS = [
  { value: 'check', label: 'Done / not done' },
  { value: 'count', label: 'Count' },
  { value: 'duration', label: 'Duration' },
] as const;

/** Check, count or duration, with its target (HD-7). A habit to break is tracked as clean days. */
export function MeasurePicker({ kind }: { kind: HabitKind }) {
  const { control, register } = useFormContext<DesignerValues>();
  const measureType = useWatch({ control, name: 'measureType' });
  const targetError = useFieldError('countTarget');
  const unitError = useFieldError('countUnit');
  const minutesError = useFieldError('durationMinutes');

  if (kind === 'break') {
    return (
      <p className="rounded-xl bg-surface-muted p-3 text-sm">
        <span className="font-medium">Tracked as clean days.</span> Each day you stay clean is a
        vote for who you want to become.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Controller
        control={control}
        name="measureType"
        render={({ field }) => (
          <ChoiceGroup
            legend="How will you measure it?"
            value={field.value}
            options={MEASURE_OPTIONS}
            onChange={field.onChange}
          />
        )}
      />
      {measureType === 'count' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Target"
            type="number"
            inputMode="numeric"
            min={1}
            error={targetError}
            {...register('countTarget')}
          />
          <TextField
            label="Unit"
            placeholder="e.g. push-ups"
            maxLength={24}
            error={unitError}
            {...register('countUnit')}
          />
        </div>
      )}
      {measureType === 'duration' && (
        <TextField
          label="Minutes"
          type="number"
          inputMode="numeric"
          min={1}
          max={1440}
          className="max-w-40"
          error={minutesError}
          {...register('durationMinutes')}
        />
      )}
    </div>
  );
}

/** The emoji a habit can have, by theme (the templates' are among them). */
const ICON_GROUPS: readonly { title: string; icons: readonly string[] }[] = [
  {
    title: 'Move',
    icons: ['🏃', '🚶', '🚴', '🏊', '💪', '🏋️', '🧘', '🤸', '⚽', '🧗', '🥾', '🛹'],
  },
  {
    title: 'Mind',
    icons: ['📖', '✍️', '🧠', '🎧', '🎸', '🎨', '🗣️', '🧩', '🙏', '📝', '🌍', '🎹'],
  },
  {
    title: 'Health',
    icons: ['💧', '🥗', '🍎', '😴', '🦷', '💊', '🌞', '🫁', '🥛', '🧴', '🛌', '❤️'],
  },
  {
    title: 'Home & work',
    icons: ['🧹', '🧺', '🍳', '💻', '📅', '💰', '🌱', '🐕', '📞', '🧾', '🪴', '🎯'],
  },
  {
    title: 'Less of',
    icons: ['📵', '🍩', '🚭', '🍷', '🍬', '🎮', '📺', '☕', '🛒', '🍟', '🥤', '⏰'],
  },
];

/** An emoji for the habit, or none: a row that opens a grid sheet. */
export function IconPicker() {
  const { control } = useFormContext<DesignerValues>();
  return (
    <Controller
      control={control}
      name="icon"
      render={({ field }) => (
        <GridPicker
          label="Icon"
          value={field.value}
          onChange={field.onChange}
          display={
            field.value ? (
              <span aria-hidden="true" className="text-2xl leading-none">
                {field.value}
              </span>
            ) : (
              'None'
            )
          }
          groups={[
            {
              options: [
                {
                  value: '',
                  label: 'No icon',
                  content: <span className="text-xs text-ink-muted">None</span>,
                },
              ],
            },
            ...ICON_GROUPS.map((group) => ({
              title: group.title,
              options: group.icons.map((icon) => ({
                value: icon,
                label: `Icon ${icon}`,
                content: (
                  <span aria-hidden="true" className="text-2xl leading-none">
                    {icon}
                  </span>
                ),
              })),
            })),
          ]}
        />
      )}
    />
  );
}

/** One of the habit colour tokens: a row that opens a grid of swatches. */
export function ColorPicker() {
  const { control } = useFormContext<DesignerValues>();
  return (
    <Controller
      control={control}
      name="color"
      render={({ field }) => (
        <GridPicker
          label="Colour"
          value={field.value}
          onChange={field.onChange}
          columns={4}
          round
          display={
            <>
              <span
                aria-hidden="true"
                className={`size-5 rounded-full ${HABIT_COLOR_CLASSES[field.value].swatch}`}
              />
              {HABIT_COLOR_LABELS[field.value]}
            </>
          }
          groups={[
            {
              options: HABIT_COLORS.map((color) => ({
                value: color,
                label: HABIT_COLOR_LABELS[color],
                content: (
                  <span
                    aria-hidden="true"
                    className={`size-9 rounded-full ${HABIT_COLOR_CLASSES[color].swatch}`}
                  />
                ),
              })),
            },
          ]}
        />
      )}
    />
  );
}
