import {
  type Habit,
  type HabitEntry,
  isCompletion,
  type LocalDate,
  measureOn,
  measureTarget,
  type WeekProgress,
} from '@habit/shared';
import { m } from 'motion/react';
import { type ReactNode, useEffect, useRef } from 'react';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';
import { CheckIcon, MinimumIcon, MoreIcon, SkipIcon, UndoIcon } from '../../components/icons';
import { Link } from '../../components/Link';
import { AnimatedNumber } from '../../components/motion/AnimatedNumber';
import { SPRING, TRANSITION } from '../../components/motion/transitions';
import { useGoneAfter } from '../../components/motion/useGoneAfter';
import { prefersReducedMotion } from '../../lib/reduced-motion';
import { useSwipeAction } from '../../lib/useSwipeAction';
import { cueText, stackText } from '../designer/habit-text';
import { useCardTransition } from '../designer/habit-transition';
import { CheckButton } from './CheckButton';
import { valueText } from './feedback';
import { STATUS_LABELS } from './status-text';

interface TodayHabitCardProps {
  habit: Habit;
  habits: readonly Habit[];
  today: LocalDate;
  entry: HabitEntry | undefined;
  streak: number;
  streakUnit: 'day' | 'week';
  week?: WeekProgress;
  /** A break habit whose yesterday isn't logged: offer "clean / slipped" (§4, rule 5). */
  askAboutYesterday: boolean;
  /** The check button: done, the number sheet for a counted habit, or undo when done. */
  onCheck: () => void;
  /** Swiped right: done (a counted habit at its target), or undo when done. */
  onComplete: () => void;
  /** The 2-minute version, from the actions a swipe left shows. Left out for break habits. */
  onMinimum?: () => void;
  /** Skip, from the actions a swipe left shows. */
  onSkip: () => void;
  /** ⋯, a long press, and More in the actions a swipe left shows. */
  onMore: () => void;
  onLogYesterday: (status: 'done' | 'missed') => void;
  /** The first card on this device: it peeks once, to show that cards can be swiped. */
  hint?: boolean;
  /** Just designed (the Designer's save): a ring settles round it, and it's scrolled into view. */
  highlight?: boolean;
}

/** px. Each action a swipe left shows. */
const ACTION_WIDTH = 72;

/**
 * One habit on Today (docs/08-mobile-app-experience.md §4.2): its name and cue (Law 1), the day's
 * status, the streak, and a 56 px check button within the thumb's reach. Done, the card is tinted
 * in the habit's colour. Tapping the card opens the habit's page; tapping a completed habit's
 * check again undoes it.
 *
 * On a touch screen (§4.2's gesture table): swipe right to complete (or undo), swipe left for the
 * 2-minute version, Skip and More, hold for the same actions as ⋯. Each gesture's result is also
 * a button on the card (the check, ⋯), which is what a mouse, a keyboard and the tests use.
 */
export function TodayHabitCard({
  habit,
  habits,
  today,
  entry,
  streak,
  streakUnit,
  week,
  askAboutYesterday,
  onCheck,
  onComplete,
  onMinimum,
  onSkip,
  onMore,
  onLogYesterday,
  hint = false,
  highlight = false,
}: TodayHabitCardProps) {
  const transition = useCardTransition(habit.id);
  const colors = HABIT_COLOR_CLASSES[habit.color];
  const completed = isCompletion(entry?.status);
  const measure = measureOn(habit, today);
  const target = measureTarget(measure);
  const cue = [cueText(habit), stackText(habit, habits)].filter(Boolean).join(' · ');

  const actions: SwipeActionButton[] = [
    ...(onMinimum
      ? [
          {
            label: '2-minute',
            name: `2-minute version of ${habit.name}`,
            icon: <MinimumIcon />,
            className: `${colors.swatch} text-on-brand`,
            onSelect: onMinimum,
          },
        ]
      : []),
    {
      label: 'Skip',
      name: `Skip ${habit.name}`,
      icon: <SkipIcon />,
      className: 'bg-line text-ink',
      onSelect: onSkip,
    },
    {
      label: 'More',
      name: `More for ${habit.name}`,
      icon: <MoreIcon />,
      className: 'bg-surface-muted text-ink',
      onSelect: onMore,
    },
  ];
  const root = useRef<HTMLDivElement>(null);
  const swipe = useSwipeAction({
    root,
    trayWidth: actions.length * ACTION_WIDTH,
    onComplete,
    onLongPress: onMore,
    hint,
  });

  const status =
    entry &&
    [
      entry.status === 'minimum' && entry.value === null
        ? '2-minute version logged'
        : STATUS_LABELS[habit.kind][entry.status],
      // Only a number that was logged (the 2-minute version can have none).
      isCompletion(entry.status) && entry.value !== null
        ? valueText(measure, entry.value)
        : undefined,
      entry.skipReason,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <div ref={root} className="relative [view-transition-class:habit-card]" style={transition.card}>
      {highlight && <HighlightRing className={colors.border} />}
      {swipe.side === 'complete' && (
        <SwipeComplete
          armed={swipe.armed}
          colors={colors}
          icon={completed ? <UndoIcon /> : <CheckIcon />}
          label={completed ? 'Undo' : habit.kind === 'break' ? 'Clean' : 'Done'}
        />
      )}
      {swipe.side === 'actions' && (
        <SwipeActions actions={actions} open={swipe.open} onUsed={swipe.close} />
      )}
      {/* While it follows the finger it isn't "pressed" (that would dim it, showing what's
          behind). */}
      <m.div
        {...swipe.card}
        className={`relative flex touch-pan-y items-center gap-3 rounded-card border py-3 pr-3 pl-4 select-none [-webkit-touch-callout:none] ${
          swipe.dragging ? '' : 'press-card'
        } ${completed ? `${colors.soft} ${colors.softBorder}` : 'border-line bg-surface'}`}
      >
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-2">
            {habit.icon ? (
              <span
                aria-hidden="true"
                className="shrink-0 text-lg leading-none [view-transition-class:habit-icon]"
                style={transition.icon}
              >
                {habit.icon}
              </span>
            ) : (
              <span
                aria-hidden="true"
                className={`size-2.5 shrink-0 rounded-full [view-transition-class:habit-icon] ${colors.swatch}`}
                style={transition.icon}
              />
            )}
            {/* The whole card opens the habit: the link stretches over it (its buttons sit above). */}
            <Link
              to={`/habits/${habit.id}`}
              data-card-link
              draggable={false}
              className="min-w-0 truncate text-headline after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-brand"
            >
              <span className="[view-transition-class:habit-title]" style={transition.title}>
                {habit.name}
              </span>
            </Link>
          </p>
          {cue && <p className="mt-0.5 truncate text-sm text-ink-muted">{cue}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-muted empty:hidden">
            {habit.kind === 'break' && (
              <span className="rounded-full bg-surface-muted px-2 py-0.5">Break</span>
            )}
            {status && <span className="font-medium text-ink">{status}</span>}
            {week && <WeekDots week={week} dotClassName={colors.swatch} />}
            {!status && target !== undefined && <span>Target {valueText(measure, null)}</span>}
            {streak > 0 && (
              <span className="rounded-full bg-surface-muted px-2 py-0.5 font-semibold text-ink">
                <span aria-hidden="true" className="inline-flex">
                  🔥&nbsp;
                  <AnimatedNumber value={streak} />
                </span>
                <span className="sr-only">
                  {streak}-{streakUnit} streak
                </span>
              </span>
            )}
          </p>
          {entry?.note && <p className="mt-1 text-sm text-ink-muted">“{entry.note}”</p>}
          {askAboutYesterday && (
            <div className="relative z-10 mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-ink-muted">Log yesterday?</span>
              <button
                type="button"
                aria-label={`${habit.name} yesterday: clean`}
                onClick={() => onLogYesterday('done')}
                className="press min-h-11 rounded-control border border-line bg-surface px-3 font-medium hover:bg-surface-muted"
              >
                Clean
              </button>
              <button
                type="button"
                aria-label={`${habit.name} yesterday: slipped`}
                onClick={() => onLogYesterday('missed')}
                className="press min-h-11 rounded-control border border-line bg-surface px-3 font-medium hover:bg-surface-muted"
              >
                Slipped
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          aria-label={`More options for ${habit.name}`}
          onClick={onMore}
          className="press relative z-10 grid size-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-surface-muted"
        >
          <MoreIcon className="size-5" />
        </button>

        <CheckButton
          habit={habit}
          entry={entry}
          target={target}
          label={
            target !== undefined
              ? `Log ${habit.name}`
              : `Mark ${habit.name} ${habit.kind === 'break' ? 'clean' : 'done'}`
          }
          onCheck={onCheck}
        />
      </m.div>
    </div>
  );
}

/** s. How long the highlight ring stays (the `highlight` keyframes in styles/index.css). */
const HIGHLIGHT_SECONDS = 2.4;

/**
 * Round a habit that was just designed, on Today (docs/08-mobile-app-experience.md §4.6): a ring
 * in its colour settles round the card, then fades (with reduced motion it only fades). The card
 * is scrolled into view first if it's off screen. It's only a picture: the toast says it's saved.
 */
function HighlightRing({ className }: { className: string }) {
  const ring = useRef<HTMLSpanElement>(null);
  const gone = useGoneAfter(HIGHLIGHT_SECONDS);
  useEffect(() => {
    const card = ring.current?.parentElement;
    if (!card) return;
    const { top, bottom } = card.getBoundingClientRect();
    // Clear of the top bar and the tab bar.
    if (top < 56 || bottom > window.innerHeight - 96) {
      card.scrollIntoView?.({
        block: 'center',
        behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      });
    }
  }, []);
  if (gone) return null;
  return (
    <span
      ref={ring}
      aria-hidden="true"
      className={`pointer-events-none absolute -inset-1 rounded-[calc(var(--radius-card)+0.25rem)] border-2 motion-safe:animate-highlight motion-reduce:animate-highlight-fade ${className}`}
    />
  );
}

/** Behind a card swiped right: its colour, filling in once letting go would complete it. */
function SwipeComplete({
  armed,
  colors,
  icon,
  label,
}: {
  armed: boolean;
  colors: (typeof HABIT_COLOR_CLASSES)[keyof typeof HABIT_COLOR_CLASSES];
  icon: ReactNode;
  label: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`absolute inset-0 flex items-center overflow-hidden rounded-card pl-5 font-semibold ${colors.soft} ${colors.text}`}
    >
      <m.span
        className={`absolute inset-0 ${colors.swatch}`}
        initial={false}
        animate={{ opacity: armed ? 1 : 0 }}
        transition={TRANSITION.fast}
      />
      <span
        className={`relative flex items-center gap-2 [&>svg]:size-6 ${armed ? 'text-on-brand' : ''}`}
      >
        <m.span
          className="grid [&>svg]:size-6"
          initial={false}
          animate={{ scale: armed ? 1.2 : 1 }}
          transition={SPRING.snappy}
        >
          {icon}
        </m.span>
        {label}
      </span>
    </div>
  );
}

interface SwipeActionButton {
  /** On the button. */
  label: string;
  /** Its accessible name, with the habit's name. */
  name: string;
  icon: ReactNode;
  className: string;
  onSelect: () => void;
}

/**
 * Behind a card swiped left: its actions (the same as in ⋯). Until the card stays open they can't
 * be reached (inert, hidden from screen readers); ⋯ always can.
 */
function SwipeActions({
  actions,
  open,
  onUsed,
}: {
  actions: readonly SwipeActionButton[];
  open: boolean;
  onUsed: () => void;
}) {
  return (
    <div
      aria-hidden={open ? undefined : true}
      inert={!open}
      className="absolute inset-0 flex justify-end overflow-hidden rounded-card bg-surface-muted"
    >
      {actions.map((action) => (
        <button
          key={action.label}
          type="button"
          aria-label={action.name}
          onClick={() => {
            onUsed();
            action.onSelect();
          }}
          style={{ width: ACTION_WIDTH }}
          className={`press flex shrink-0 flex-col items-center justify-center gap-1 text-xs font-semibold [&>svg]:size-5 ${action.className}`}
        >
          {action.icon}
          {action.label}
        </button>
      ))}
    </div>
  );
}

/** A `timesPerWeek` habit's week: a dot per time, filled for each completion ("●●○ this week"). */
function WeekDots({ week, dotClassName }: { week: WeekProgress; dotClassName: string }) {
  const dots = Math.max(week.target, week.completions);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="flex gap-1">
        {Array.from({ length: dots }, (_, index) => (
          <span
            key={index}
            className={`size-2 rounded-full ${index < week.completions ? dotClassName : 'bg-line'}`}
          />
        ))}
      </span>
      <span>
        <span className="sr-only">
          {week.completions} / {week.target}{' '}
        </span>
        this week
      </span>
    </span>
  );
}
