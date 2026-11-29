import {
  type HabitKind,
  NewPlanSchema,
  PLAN_TEXT_MAX,
  SLIP_CATEGORIES,
  type SlipCategory,
} from '@habit/shared';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { ChoiceGroup } from '../../components/ChoiceGroup';
import { TextField } from '../../components/TextField';
import { CATEGORY_LABELS, exampleFor } from './planner-text';

export interface PlanDraft {
  category: SlipCategory;
  ifTrigger: string;
  thenResponse: string;
}

const CATEGORY_OPTIONS = SLIP_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] }));

/** Category chips: what got (or could get) in the way. */
export function CategoryChips({
  legend,
  value,
  onChange,
}: {
  legend: string;
  value: SlipCategory | undefined;
  onChange: (category: SlipCategory) => void;
}) {
  return (
    <ChoiceGroup legend={legend} value={value} options={CATEGORY_OPTIONS} onChange={onChange} />
  );
}

interface ObstaclePlanFormProps {
  kind: HabitKind;
  /** The "then" a new plan starts with: the habit's 2-minute version (§3.1). */
  suggestedThen: string;
  initial?: PlanDraft;
  submitLabel: string;
  onSubmit: (plan: PlanDraft) => void;
  onCancel?: () => void;
}

/**
 * An if-then plan (docs/modules/03-slip-up-planner.md §3.1): category chips → "If…" → "then I
 * will…", with a starter example for the category. Not a <form>: it also sits inside the Designer
 * wizard's form.
 */
export function ObstaclePlanForm({
  kind,
  suggestedThen,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: ObstaclePlanFormProps) {
  const [category, setCategory] = useState<SlipCategory>(initial?.category ?? 'time');
  const [ifTrigger, setIfTrigger] = useState(initial?.ifTrigger ?? '');
  const [thenResponse, setThenResponse] = useState(initial?.thenResponse ?? suggestedThen);
  const [errors, setErrors] = useState<Partial<Record<'ifTrigger' | 'thenResponse', string>>>({});
  const example = exampleFor(category, kind);

  const submit = () => {
    const parsed = NewPlanSchema.safeParse({
      id: crypto.randomUUID(),
      category,
      ifTrigger,
      thenResponse,
    });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === 'ifTrigger' || field === 'thenResponse') next[field] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    onSubmit({
      category: parsed.data.category,
      ifTrigger: parsed.data.ifTrigger,
      thenResponse: parsed.data.thenResponse,
    });
  };

  return (
    <div role="group" aria-label="If-then plan" className="flex flex-col gap-4">
      <CategoryChips legend="What could get in the way?" value={category} onChange={setCategory} />
      {example && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <span>
            Example:{' '}
            <em>
              If {example.ifTrigger} → {example.thenResponse}.
            </em>
          </span>
          <button
            type="button"
            onClick={() => {
              setIfTrigger(example.ifTrigger);
              setThenResponse(example.thenResponse);
            }}
            className="press min-h-11 rounded-full border border-line px-3 text-xs font-medium text-ink hover:bg-surface-muted"
          >
            Use this example
          </button>
        </p>
      )}
      <TextField
        label="If…"
        value={ifTrigger}
        maxLength={PLAN_TEXT_MAX}
        placeholder="I’m running late in the morning"
        error={errors.ifTrigger}
        onChange={(event) => setIfTrigger(event.target.value)}
      />
      <TextField
        label="then I will…"
        value={thenResponse}
        maxLength={PLAN_TEXT_MAX}
        placeholder="do the 2-minute version at lunch"
        error={errors.thenResponse}
        hint="Make it small enough to do on a bad day."
        onChange={(event) => setThenResponse(event.target.value)}
      />
      <div className="flex flex-wrap justify-end gap-2">
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button onClick={submit}>{submitLabel}</Button>
      </div>
    </div>
  );
}
