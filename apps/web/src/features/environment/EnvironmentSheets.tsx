import {
  cueChangePlaceholder,
  ENVIRONMENT_CUE_CHANGE_MAX,
  ENVIRONMENT_CUE_TEXT_MAX,
  ENVIRONMENT_SPACE_KINDS,
  ENVIRONMENT_SPACE_NAME_MAX,
  type EnvironmentCue,
  type EnvironmentCueEffect,
  EnvironmentCueInputSchema,
  type EnvironmentSpace,
  type EnvironmentSpaceKind,
  EnvironmentSpaceInputSchema,
  SPACE_KIND_LABEL,
  SPACE_STARTERS,
} from '@habit/shared';
import { type FormEvent, useState } from 'react';
import { useEnvironmentActions } from '../../api/environment';
import { Button } from '../../components/Button';
import { ChoiceGroup } from '../../components/ChoiceGroup';
import { Sheet } from '../../components/Sheet';
import { TextField } from '../../components/TextField';
import { EFFECT_LABEL, EFFECT_SYMBOL } from './effects';

const KIND_OPTIONS = ENVIRONMENT_SPACE_KINDS.map((value) => ({
  value,
  label: SPACE_KIND_LABEL[value],
}));

const EFFECT_OPTIONS = (['helps', 'hurts'] as const).map((value) => ({
  value,
  label: `${EFFECT_SYMBOL[value]} ${EFFECT_LABEL[value]}`,
}));

/** Add a space (or, with `space`, rename it or change its kind). */
export function SpaceSheet({ space, onClose }: { space?: EnvironmentSpace; onClose: () => void }) {
  const { addSpace, updateSpace } = useEnvironmentActions();
  const [name, setName] = useState(space?.name ?? '');
  const [kind, setKind] = useState<EnvironmentSpaceKind>(space?.kind ?? 'place');
  const [error, setError] = useState<string>();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = EnvironmentSpaceInputSchema.safeParse({ name, kind });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    if (space) updateSpace(space, parsed.data);
    else addSpace(parsed.data);
    onClose();
  };

  return (
    <Sheet title={space ? 'Edit space' : 'Add a space'} onClose={onClose}>
      <form onSubmit={submit} noValidate className="space-y-4">
        <ChoiceGroup
          legend="What kind of space?"
          value={kind}
          options={KIND_OPTIONS}
          onChange={setKind}
        />
        <TextField
          label="Name"
          placeholder="e.g. Bedroom, Phone home screen, Colleagues"
          maxLength={ENVIRONMENT_SPACE_NAME_MAX}
          value={name}
          onChange={(event) => setName(event.target.value)}
          error={error}
          autoFocus
        />
        <div role="group" aria-label="Suggestions" className="flex flex-wrap gap-2">
          {SPACE_STARTERS[kind].map((starter) => (
            <button
              key={starter}
              type="button"
              onClick={() => setName(starter)}
              className="press min-h-11 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-muted"
            >
              {starter}
            </button>
          ))}
        </div>
        <Button type="submit">{space ? 'Save' : 'Add space'}</Button>
      </form>
    </Sheet>
  );
}

/** Add a cue to `space` (or, with `cue`, edit it). */
export function CueSheet({
  space,
  cue,
  onClose,
}: {
  space: EnvironmentSpace;
  cue?: EnvironmentCue;
  onClose: () => void;
}) {
  const { addCue, updateCue } = useEnvironmentActions();
  const [text, setText] = useState(cue?.text ?? '');
  const [effect, setEffect] = useState<EnvironmentCueEffect>(cue?.effect ?? 'hurts');
  const [change, setChange] = useState(cue?.change ?? '');
  const [error, setError] = useState<string>();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = EnvironmentCueInputSchema.safeParse({
      spaceId: space.id,
      text,
      effect,
      change,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    const { text: cleanText, effect: cleanEffect, change: cleanChange } = parsed.data;
    if (cue) updateCue(cue, { text: cleanText, effect: cleanEffect, change: cleanChange });
    else addCue(parsed.data);
    onClose();
  };

  return (
    <Sheet
      title={cue ? 'Edit cue' : 'Add a cue'}
      description={`In ${space.name}`}
      onClose={onClose}
    >
      <form onSubmit={submit} noValidate className="space-y-4">
        <TextField
          label="What is there, and what does it prompt?"
          placeholder="e.g. Charger next to the bed → scrolling"
          maxLength={ENVIRONMENT_CUE_TEXT_MAX}
          value={text}
          onChange={(event) => setText(event.target.value)}
          error={error}
          autoFocus
        />
        <ChoiceGroup
          legend="Does it help or hurt?"
          value={effect}
          options={EFFECT_OPTIONS}
          onChange={setEffect}
        />
        <TextField
          label="One change (optional)"
          placeholder={cueChangePlaceholder(effect)}
          maxLength={ENVIRONMENT_CUE_CHANGE_MAX}
          value={change}
          onChange={(event) => setChange(event.target.value)}
        />
        <Button type="submit">{cue ? 'Save' : 'Add cue'}</Button>
      </form>
    </Sheet>
  );
}
