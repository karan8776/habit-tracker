import { zodResolver } from '@hookform/resolvers/zod';
import { type IdentityInput, IdentityInputSchema } from '@habit/shared';
import { useEffect } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { Button } from '../../components/Button';
import { ActionBar } from '../../components/ActionBar';
import { TextAreaField } from '../../components/TextAreaField';
import { TextField } from '../../components/TextField';
import { Suggestions } from '../designer/fields';
import { suggestionsFor } from '../designer/suggestions';

/** What the inputs hold: plain strings (the schema trims them and turns empty ones into null). */
type IdentityFormValues = z.input<typeof IdentityInputSchema>;

interface IdentityFormProps {
  initial?: { statement: string; why: string | null; goal: string | null };
  submitLabel: string;
  onSubmit: (input: IdentityInput) => void;
  onCancel?: () => void;
  /** Told whether anything was typed (changed from `initial`), e.g. to ask before leaving. */
  onDirtyChange?: (dirty: boolean) => void;
}

/** "Who do you want to become?" (HD-1): a statement, and optionally why and a goal. */
export function IdentityForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
  onDirtyChange,
}: IdentityFormProps) {
  const {
    register,
    handleSubmit,
    setValue,
    setFocus,
    formState: { errors, isDirty },
  } = useForm<IdentityFormValues, unknown, IdentityInput>({
    resolver: zodResolver(IdentityInputSchema),
    defaultValues: {
      statement: initial?.statement ?? '',
      why: initial?.why ?? '',
      goal: initial?.goal ?? '',
    },
  });
  useEffect(() => onDirtyChange?.(isDirty), [isDirty, onDirtyChange]);

  return (
    <form
      noValidate
      onSubmit={(event) => void handleSubmit(onSubmit)(event)}
      className="grid gap-5"
    >
      <div className="flex flex-col gap-2">
        <TextField
          label="Identity statement"
          placeholder="e.g. I am someone who moves every day"
          maxLength={200}
          error={errors.statement?.message}
          hint="Write it as who you are, not what you want: “I am a reader”, not “I want to read more”."
          {...register('statement')}
        />
        <Suggestions
          examples={suggestionsFor('identity', 'build')}
          onPick={(example) => {
            setValue('statement', example, { shouldDirty: true });
            setFocus('statement');
          }}
        />
      </div>
      <TextAreaField
        label="Why it matters (optional)"
        hint="The deeper reason, or what it leads to."
        maxLength={500}
        error={errors.why?.message}
        {...register('why')}
      />
      <TextField
        label="A goal for context (optional)"
        placeholder="e.g. Run a 10K in March"
        maxLength={200}
        error={errors.goal?.message}
        {...register('goal')}
      />
      <ActionBar>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" className="ml-auto">
          {submitLabel}
        </Button>
      </ActionBar>
    </form>
  );
}
