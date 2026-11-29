import {
  type CheckInRequest,
  ENTRY_NOTE_MAX,
  type Habit,
  type HabitEntry,
  type LocalDate,
  measureOn,
  measureTarget,
  SKIP_REASON_MAX,
  SKIP_REASONS,
} from '@habit/shared';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { Button } from '../../components/Button';
import { Sheet } from '../../components/Sheet';
import { TextAreaField } from '../../components/TextAreaField';
import { TextField } from '../../components/TextField';
import { formatDay } from '../../lib/format';
import { STATUS_LABELS } from './status-text';

type View = 'menu' | 'value' | 'skip' | 'note';

interface CheckInSheetProps {
  habit: Habit;
  date: LocalDate;
  today: LocalDate;
  entry: HabitEntry | undefined;
  /** Logs the day (`null` clears it). Returns false if it was refused: the sheet stays open. */
  onSubmit: (request: CheckInRequest | null) => boolean;
  onClose: () => void;
  /** After "I slipped" marked the day missed: open the slip-up flow (Module 3). */
  onSlipped?: () => void;
  /** Open straight on the number pad (tapping a count or duration habit). */
  initialView?: View;
}

/**
 * Everything one day of one habit can be (docs/modules/02-tracker.md §3.2): done, the 2-minute
 * version, skipped with a reason, slipped, a note, or cleared. Today's ⋯ menu and the heatmap's
 * day editor both open it.
 */
export function CheckInSheet({
  habit,
  date,
  today,
  entry,
  onSubmit,
  onClose,
  onSlipped,
  initialView = 'menu',
}: CheckInSheetProps) {
  const [view, setView] = useState<View>(initialView);
  const measure = measureOn(habit, date);
  const hasValue = measureTarget(measure) !== undefined;
  const isBreak = habit.kind === 'break';
  const submit = (request: CheckInRequest | null) => {
    if (onSubmit(request)) onClose();
  };
  /** Keeps the note when the status changes (a PUT replaces the whole entry). */
  const withNote = (request: CheckInRequest): CheckInRequest => ({ ...request, note: entry?.note });

  const when = date === today ? 'Today' : formatDay(date);
  const description = (
    <>
      {when}
      {entry && ` · ${STATUS_LABELS[habit.kind][entry.status]}`}
    </>
  );

  return (
    <Sheet title={habit.name} description={description} onClose={onClose}>
      {view === 'menu' && (
        <ul className="flex flex-col gap-2">
          {isBreak ? (
            <Option
              label="Stayed clean"
              detail="A clean day is a vote too."
              current={entry?.status === 'done'}
              onClick={() => submit(withNote({ status: 'done' }))}
            />
          ) : hasValue ? (
            <Option
              label="Log a number"
              detail={`The target is ${measureTarget(measure)}. Less still counts as the 2-minute version.`}
              current={entry?.status === 'done' || entry?.status === 'minimum'}
              onClick={() => setView('value')}
            />
          ) : (
            <Option
              label="Done"
              detail={habit.fullVersion ?? undefined}
              current={entry?.status === 'done'}
              onClick={() => submit(withNote({ status: 'done' }))}
            />
          )}
          {!isBreak && (
            <Option
              label="Did the 2-minute version"
              detail={habit.design.easy.twoMinuteVersion}
              current={entry?.status === 'minimum' && entry.value === null}
              onClick={() => submit(withNote({ status: 'minimum' }))}
            />
          )}
          <Option
            label="Skip"
            detail="Sick, travel or a planned rest day. Skips don’t break a streak."
            current={entry?.status === 'skipped'}
            onClick={() => setView('skip')}
          />
          <Option
            label="I slipped"
            detail={
              isBreak
                ? 'Log it honestly: one slip is an accident, not a pattern. Then: what got in the way?'
                : 'Marks the day as missed. Then: what got in the way, and your next step.'
            }
            current={entry?.status === 'missed'}
            onClick={() => {
              if (!onSubmit(withNote({ status: 'missed' }))) return;
              onClose();
              onSlipped?.();
            }}
          />
          {entry && (
            <Option
              label={entry.note ? 'Edit note' : 'Add note'}
              detail={entry.note ?? undefined}
              onClick={() => setView('note')}
            />
          )}
          {entry && (
            <Option
              label="Clear this day"
              detail="Removes the check-in."
              onClick={() => submit(null)}
            />
          )}
        </ul>
      )}

      {view === 'value' && hasValue && (
        <NumberPad
          target={measureTarget(measure)!}
          unit={measure.type === 'count' ? measure.unit : 'minutes'}
          initial={entry?.value ?? null}
          onSubmit={(value) => submit(withNote({ status: 'done', value }))}
        />
      )}

      {view === 'skip' && (
        <SkipForm
          initial={entry?.status === 'skipped' ? (entry.skipReason ?? '') : ''}
          onSubmit={(skipReason) => submit(withNote({ status: 'skipped', skipReason }))}
        />
      )}

      {view === 'note' && entry && (
        <NoteForm
          initial={entry.note ?? ''}
          onSubmit={(note) =>
            submit({
              status: entry.status,
              value: entry.value,
              skipReason: entry.skipReason,
              note,
            })
          }
        />
      )}
    </Sheet>
  );
}

function Option({
  label,
  detail,
  current = false,
  onClick,
}: {
  label: string;
  detail?: ReactNode;
  current?: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={current || undefined}
        className={`press flex min-h-11 w-full flex-col items-start rounded-xl border px-4 py-3 text-left hover:bg-surface-muted ${
          current ? 'border-brand bg-brand-soft' : 'border-line'
        }`}
      >
        <span className="text-sm font-semibold">
          {label}
          {current && <span className="ml-2 text-xs font-medium text-brand-strong">Current</span>}
        </span>
        {detail && <span className="text-sm text-ink-muted">{detail}</span>}
      </button>
    </li>
  );
}

/** A big number input with −/+ and a one-tap target (count and duration habits). */
export function NumberPad({
  target,
  unit,
  initial,
  onSubmit,
}: {
  target: number;
  unit: string;
  initial: number | null;
  onSubmit: (value: number) => void;
}) {
  const id = useId();
  const [text, setText] = useState(initial === null ? '' : String(initial));
  const value = Number(text.replace(',', '.'));
  const valid = text.trim() !== '' && Number.isFinite(value) && value > 0;
  const step = (delta: number) =>
    setText(String(Math.max(0, (Number.isFinite(value) ? value : 0) + delta)));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) onSubmit(value);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <label htmlFor={id} className="text-sm font-medium">
        How many {unit}?
      </label>
      <div className="flex items-center gap-2">
        <Button variant="secondary" aria-label="One less" onClick={() => step(-1)}>
          −
        </Button>
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          autoFocus
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="min-h-14 w-full min-w-0 rounded-lg border border-line bg-surface px-3 text-center text-2xl font-semibold text-ink"
        />
        <Button variant="secondary" aria-label="One more" onClick={() => step(1)}>
          +
        </Button>
      </div>
      <p className="text-sm text-ink-muted">
        {target} {unit} or more is done. Less still counts as the 2-minute version.
      </p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={() => setText(String(target))}>
          Target: {target}
        </Button>
        <Button type="submit" disabled={!valid}>
          Log it
        </Button>
      </div>
    </form>
  );
}

function SkipForm({ initial, onSubmit }: { initial: string; onSubmit: (reason: string) => void }) {
  const [reason, setReason] = useState(initial);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(reason);
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">Why are you skipping?</legend>
        <div className="flex flex-wrap gap-2">
          {SKIP_REASONS.map((option) => (
            <Button
              key={option}
              variant={reason === option ? 'primary' : 'secondary'}
              aria-pressed={reason === option}
              onClick={() => setReason(option)}
            >
              {option}
            </Button>
          ))}
        </div>
      </fieldset>
      <TextField
        label="Reason (optional)"
        value={reason}
        maxLength={SKIP_REASON_MAX}
        onChange={(event) => setReason(event.target.value)}
        hint="Skips are neutral, but they show up in your weekly review."
      />
      <div className="flex justify-end">
        <Button type="submit">Skip the day</Button>
      </div>
    </form>
  );
}

function NoteForm({ initial, onSubmit }: { initial: string; onSubmit: (note: string) => void }) {
  const [note, setNote] = useState(initial);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(note);
      }}
    >
      <TextAreaField
        label="Note"
        value={note}
        maxLength={ENTRY_NOTE_MAX}
        rows={3}
        autoFocus
        onChange={(event) => setNote(event.target.value)}
      />
      <div className="flex justify-end">
        <Button type="submit">Save note</Button>
      </div>
    </form>
  );
}
