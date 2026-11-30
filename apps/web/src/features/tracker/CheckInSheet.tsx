import {
  type CheckInRequest,
  ENTRY_NOTE_MAX,
  type Habit,
  type HabitColor,
  type HabitEntry,
  type LocalDate,
  measureOn,
  measureTarget,
  SKIP_REASON_MAX,
  SKIP_REASONS,
} from '@habit/shared';
import { AnimatePresence } from 'motion/react';
import { type FormEvent, type ReactNode, useId, useState } from 'react';
import { ActionSheet, type SheetAction } from '../../components/ActionSheet';
import { Button } from '../../components/Button';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';
import {
  CheckIcon,
  MinimumIcon,
  NoteIcon,
  NumberIcon,
  SkipIcon,
  SlipIcon,
  TrashIcon,
} from '../../components/icons';
import { Sheet } from '../../components/Sheet';
import { TextAreaField } from '../../components/TextAreaField';
import { TextField } from '../../components/TextField';
import { formatDay } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { useMediaQuery } from '../../lib/useMediaQuery';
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
 * version, skipped with a reason, slipped, a note, or cleared. Today's ⋯ and the heatmap's day
 * editor open it as an action sheet; tapping a count habit on Today opens its number pad. Render
 * it inside `<AnimatePresence>` (with a key) so it slides away when closed.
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

  const done: SheetAction = isBreak
    ? {
        label: 'Stayed clean',
        detail: 'A clean day is a vote too.',
        icon: <CheckIcon />,
        current: entry?.status === 'done',
        onSelect: () => submit(withNote({ status: 'done' })),
      }
    : hasValue
      ? {
          label: 'Log a number',
          detail: `The target is ${measureTarget(measure)}. Less still counts as the 2-minute version.`,
          icon: <NumberIcon />,
          current: entry?.status === 'done' || entry?.status === 'minimum',
          onSelect: () => setView('value'),
        }
      : {
          label: 'Done',
          detail: habit.fullVersion ?? undefined,
          icon: <CheckIcon />,
          current: entry?.status === 'done',
          onSelect: () => submit(withNote({ status: 'done' })),
        };

  const actions: SheetAction[] = [
    done,
    ...(isBreak
      ? []
      : [
          {
            label: 'Did the 2-minute version',
            detail: habit.design.easy.twoMinuteVersion,
            icon: <MinimumIcon />,
            current: entry?.status === 'minimum' && entry.value === null,
            onSelect: () => submit(withNote({ status: 'minimum' })),
          },
        ]),
    {
      label: 'Skip',
      detail: 'Sick, travel or a planned rest day. Skips don’t break a streak.',
      icon: <SkipIcon />,
      current: entry?.status === 'skipped',
      onSelect: () => setView('skip'),
    },
    {
      label: 'I slipped',
      detail: isBreak
        ? 'Log it honestly: one slip is an accident, not a pattern. Then: what got in the way?'
        : 'Marks the day as missed. Then: what got in the way, and your next step.',
      icon: <SlipIcon />,
      current: entry?.status === 'missed',
      onSelect: () => {
        if (!onSubmit(withNote({ status: 'missed' }))) return;
        onClose();
        onSlipped?.();
      },
    },
    ...(entry
      ? [
          {
            label: entry.note ? 'Edit note' : 'Add note',
            detail: entry.note ?? undefined,
            icon: <NoteIcon />,
            onSelect: () => setView('note'),
          },
          {
            label: 'Clear this day',
            detail: 'Removes the check-in.',
            icon: <TrashIcon />,
            destructive: true,
            onSelect: () => submit(null),
          },
        ]
      : []),
  ];

  const form =
    view === 'value' && hasValue ? (
      <NumberPad
        target={measureTarget(measure)!}
        unit={measure.type === 'count' ? measure.unit : 'minutes'}
        initial={entry?.value ?? null}
        color={habit.color}
        twoMinute={habit.design.easy.twoMinuteVersion}
        onSubmit={(value) => submit(withNote({ status: 'done', value }))}
        onMinimum={isBreak ? undefined : () => submit(withNote({ status: 'minimum' }))}
      />
    ) : view === 'skip' ? (
      <SkipForm
        initial={entry?.status === 'skipped' ? (entry.skipReason ?? '') : ''}
        onSubmit={(skipReason) => submit(withNote({ status: 'skipped', skipReason }))}
      />
    ) : view === 'note' && entry ? (
      <NoteForm
        initial={entry.note ?? ''}
        onSubmit={(note) =>
          submit({ status: entry.status, value: entry.value, skipReason: entry.skipReason, note })
        }
      />
    ) : null;

  // ⋯ is an action sheet. An action that needs more (a number, a reason, a note) swaps it for a
  // sheet with that form: one slides away as the other comes up.
  return (
    <AnimatePresence propagate>
      {view === 'menu' || !form ? (
        <ActionSheet
          key="menu"
          title={habit.name}
          description={description}
          actions={actions}
          onClose={onClose}
        />
      ) : (
        <Sheet key={view} title={habit.name} description={description} onClose={onClose}>
          {form}
        </Sheet>
      )}
    </AnimatePresence>
  );
}

/**
 * The quick number sheet (count and duration habits, docs/08-mobile-app-experience.md §4.2): the
 * number in large numerals with − / + either side, a bar filling in the habit's colour towards
 * the target, and one-tap tiles for the target and the 2-minute version. On a phone the keyboard
 * stays down until the number is tapped (the steppers and tiles are quicker); with a keyboard and
 * mouse the number has focus at once.
 */
export function NumberPad({
  target,
  unit,
  initial,
  color,
  twoMinute,
  onSubmit,
  onMinimum,
}: {
  target: number;
  unit: string;
  initial: number | null;
  color: HabitColor;
  /** The 2-minute version's words, on its tile. */
  twoMinute?: string;
  onSubmit: (value: number) => void;
  /** Logs the 2-minute version, without a number. Leave it out for no 2-minute tile. */
  onMinimum?: () => void;
}) {
  const id = useId();
  const touch = useMediaQuery('(pointer: coarse)');
  const [text, setText] = useState(initial === null ? '' : String(initial));
  const value = Number(text.replace(',', '.'));
  const valid = text.trim() !== '' && Number.isFinite(value) && value > 0;
  const current = Number.isFinite(value) ? value : 0;
  const progress = Math.min(Math.max(current / target, 0), 1);
  const step = (delta: number) => {
    haptic();
    setText(String(Math.max(0, current + delta)));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) onSubmit(value);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <div className="flex flex-col items-center gap-3">
        <label htmlFor={id} className="text-sm font-medium text-ink-muted">
          How many {unit}?
        </label>
        <div className="flex w-full items-center justify-center gap-4">
          <Stepper label="One less" disabled={current <= 0} onClick={() => step(-1)}>
            −
          </Stepper>
          <input
            id={id}
            type="number"
            inputMode="decimal"
            enterKeyHint="done"
            min={0}
            step="any"
            placeholder="0"
            autoFocus={!touch}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className="h-20 w-36 min-w-0 rounded-card bg-surface-muted text-center text-6xl font-bold tracking-tight text-ink tabular-nums placeholder:text-ink-muted/40"
          />
          <Stepper label="One more" onClick={() => step(1)}>
            +
          </Stepper>
        </div>
        <div
          aria-hidden="true"
          className="h-1.5 w-full max-w-56 overflow-hidden rounded-full bg-surface-muted"
        >
          <div
            className={`h-full origin-left rounded-full ${HABIT_COLOR_CLASSES[color].swatch} motion-safe:transition-transform motion-safe:duration-(--duration-base) motion-safe:ease-standard`}
            style={{ transform: `scaleX(${progress})` }}
          />
        </div>
        <p className="text-center text-sm text-ink-muted">
          {target} {unit} or more is done. Less still counts as the 2-minute version.
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <QuickTile
          name={`Log the target: ${target} ${unit}`}
          title="Target"
          detail={`${target} ${unit}`}
          onClick={() => onSubmit(target)}
        />
        {onMinimum && (
          <QuickTile
            name="Log the 2-minute version"
            title="2-minute version"
            detail={twoMinute}
            onClick={onMinimum}
          />
        )}
      </div>
      <Button type="submit" disabled={!valid} className="min-h-12 w-full rounded-card">
        Log it
      </Button>
    </form>
  );
}

/** − or + beside the number: a large round button. */
function Stepper({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="press-strong grid size-14 shrink-0 place-items-center rounded-full border border-line bg-surface text-3xl leading-none font-medium text-ink hover:bg-surface-muted disabled:opacity-40"
    >
      <span aria-hidden="true">{children}</span>
    </button>
  );
}

/** One tap logs it: the target, or the 2-minute version. */
function QuickTile({
  name,
  title,
  detail,
  onClick,
}: {
  name: string;
  title: string;
  detail?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={name}
      onClick={onClick}
      className="press flex min-h-14 min-w-0 flex-col justify-center rounded-card border border-line bg-surface-muted px-4 py-2 text-left hover:bg-line/40"
    >
      <span className="font-semibold text-ink">{title}</span>
      {detail && <span className="truncate text-sm text-ink-muted">{detail}</span>}
    </button>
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
