import { type EntryStatus, type Habit, type HabitEntry, isCompletion } from '@habit/shared';
import { m, type Transition, useReducedMotion } from 'motion/react';
import { useState } from 'react';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';
import { Burst } from '../../components/motion/Burst';
import { ProgressRing } from '../../components/motion/ProgressRing';
import { DURATION, EASE, SPRING, TRANSITION } from '../../components/motion/transitions';
import { haptic } from '../../lib/haptics';

interface CheckButtonProps {
  habit: Habit;
  entry: HabitEntry | undefined;
  /** A count or duration habit's target that day; undefined for a yes / no check. */
  target: number | undefined;
  label: string;
  onCheck: () => void;
}

/** What fills the button, and the colour of its check mark, for each state that shows one. */
interface Look {
  disc: string;
  check: string;
}

/**
 * The check button on Today (56 px, docs/08-mobile-app-experience.md §4.2, §4.3). Empty: a faint
 * ring in the habit's colour. Done: the ring fills in (a stroke going round), the button fills,
 * the check mark draws itself and particles burst out; an undo plays it backwards. The 2-minute
 * version: half filled (a shape, not only a colour). A count or duration habit's ring fills with
 * the value logged. Skipped: dashed. Missed or slipped: muted. With reduced motion the state
 * changes with a quick fade, without the burst.
 */
export function CheckButton({ habit, entry, target, label, onCheck }: CheckButtonProps) {
  const reduceMotion = useReducedMotion();
  const colors = HABIT_COLOR_CLASSES[habit.color];
  const status = entry?.status;
  const completed = isCompletion(status);
  // The value ring shows how far a counted day got: nothing logged yet, or below the target.
  const valueRing = target !== undefined && (status === undefined || status === 'minimum');
  const fill = valueRing && entry?.value != null ? entry.value / target : 0;
  const halfFilled = status === 'minimum' && fill === 0;
  const arc = status === 'done' || halfFilled ? 1 : fill;
  const filled = status !== undefined && status !== 'skipped';
  const drawn = completed || status === 'missed';

  // While the button empties (an undo), it keeps the colours it had, so it shrinks as it was.
  const look = looks(status, colors, fill > 0);
  const [shown, setShown] = useState<Look>(look ?? { disc: colors.swatch, check: 'text-on-brand' });
  if (look && (look.disc !== shown.disc || look.check !== shown.check)) setShown(look);

  // A burst each time the habit becomes done while it's on screen (not when it already was).
  const [bursts, setBursts] = useState(0);
  const [wasCompleted, setWasCompleted] = useState(completed);
  if (completed !== wasCompleted) {
    setWasCompleted(completed);
    if (completed) setBursts((count) => count + 1);
  }

  // Done: ring, then fill, then the check mark. An undo: the same, backwards.
  const timing = completed ? FORWARD : BACKWARD;
  const fade: Transition = { duration: 0, opacity: TRANSITION.fast };

  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={completed}
      onClick={() => {
        haptic();
        onCheck();
      }}
      className="press-strong relative z-10 grid size-14 shrink-0 place-items-center rounded-full"
    >
      {bursts > 0 && <Burst key={bursts} className={colors.text} />}
      <m.span
        aria-hidden="true"
        className={`absolute inset-0 overflow-hidden rounded-full ${shown.disc}`}
        initial={false}
        animate={filled ? { scale: 1, opacity: 1 } : { scale: 0.5, opacity: 0 }}
        transition={reduceMotion ? fade : timing.disc}
      >
        {halfFilled && <span className={`absolute inset-x-0 bottom-0 h-1/2 ${colors.swatch}`} />}
      </m.span>
      <span aria-hidden="true" className="absolute inset-0">
        <ProgressRing
          value={arc}
          size={56}
          thickness={3}
          className={colors.text}
          trackClassName={
            status === 'skipped' || status === 'missed' ? 'text-ink-muted' : colors.track
          }
          dashedTrack={status === 'skipped'}
          transition={timing.ring}
        />
      </span>
      {status === 'skipped' ? (
        <span aria-hidden="true" className="relative text-xl font-bold text-ink-muted">
          –
        </span>
      ) : (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`relative size-6 ${shown.check}`}
        >
          <m.path
            d="m5 12.5 4.5 4.5L19 7.5"
            initial={false}
            animate={{ pathLength: drawn ? 1 : 0, opacity: drawn ? 1 : 0 }}
            transition={reduceMotion ? fade : timing.check}
          />
        </svg>
      )}
    </button>
  );
}

/** About 400 ms in all (§4.9): the ring goes round, the button fills, the check mark draws. */
const FORWARD = {
  ring: { duration: DURATION.slow, ease: EASE.standard },
  disc: { ...SPRING.snappy, delay: 0.1, opacity: { duration: DURATION.fast, delay: 0.1 } },
  check: { duration: 0.2, ease: EASE.standard, delay: 0.2 },
} satisfies Record<string, Transition>;

/** The same, backwards and a little quicker: the check mark goes first, the ring last. */
const BACKWARD = {
  ring: { duration: DURATION.base, ease: EASE.exit, delay: 0.12 },
  disc: { duration: DURATION.fast, ease: EASE.exit, delay: 0.06 },
  check: { duration: DURATION.fast, ease: EASE.exit },
} satisfies Record<string, Transition>;

function looks(
  status: EntryStatus | undefined,
  colors: (typeof HABIT_COLOR_CLASSES)[keyof typeof HABIT_COLOR_CLASSES],
  counted: boolean,
): Look | undefined {
  switch (status) {
    case 'done':
      return { disc: colors.swatch, check: 'text-on-brand' };
    case 'minimum':
      return { disc: colors.soft, check: counted ? colors.text : 'text-on-brand' };
    case 'missed':
      return { disc: 'bg-surface-muted', check: 'text-ink-muted' };
    default:
      return undefined;
  }
}
