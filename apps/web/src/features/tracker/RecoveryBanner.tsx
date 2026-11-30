import type { Habit, LocalDate, NeverMissTwice } from '@habit/shared';
import { useId, useState } from 'react';
import { Button } from '../../components/Button';
import { ButtonLink } from '../../components/ButtonLink';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';
import { ChevronDownIcon } from '../../components/icons';
import { habitSectionUrl } from '../designer/habit-sections';
import { recoveryText } from './feedback';

export interface Recovery {
  habit: Habit;
  state: NeverMissTwice;
  /** The next step saved with a slip-up for the missed day. */
  recoveryAction?: string;
}

interface RecoveryBannersProps {
  banners: readonly Recovery[];
  today: LocalDate;
  onDoIt: (habit: Habit) => void;
  /** Opens the slip-up flow. Not offered once a slip-up was logged for the missed day. */
  onWhatGotInTheWay: (banner: Recovery) => void;
}

/** From this many, the cards collapse into one: "3 habits need you". */
const GROUP_FROM = 3;

/**
 * Never miss twice on Today (docs/08-mobile-app-experience.md §4.2): a compact card per habit,
 * so the habits themselves stay on the first screen. A single card starts open (it fits, and
 * shows the 2-minute version straight away); two start as one line each; three or more collapse
 * into one card that opens to show them.
 */
export function RecoveryBanners({
  banners,
  today,
  onDoIt,
  onWhatGotInTheWay,
}: RecoveryBannersProps) {
  // Only the cards the user opened or closed; the others follow the rule above.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [groupOpen, setGroupOpen] = useState(false);
  const groupId = useId();

  const cards = banners.map((banner) => {
    const id = banner.habit.id;
    const expanded = toggled[id] ?? banners.length === 1;
    return (
      <RecoveryBanner
        key={id}
        {...banner}
        today={today}
        expanded={expanded}
        inGroup={banners.length >= GROUP_FROM}
        onToggle={() => setToggled((all) => ({ ...all, [id]: !expanded }))}
        onDoIt={() => onDoIt(banner.habit)}
        onWhatGotInTheWay={
          banner.recoveryAction || !banner.state.lastMissed
            ? undefined
            : () => onWhatGotInTheWay(banner)
        }
      />
    );
  });

  if (banners.length === 0) return null;
  if (banners.length < GROUP_FROM) return <div className="space-y-2">{cards}</div>;

  const title = `${banners.length} habits need you`;
  return (
    <section aria-label={title} className="rounded-card border border-warn/40 bg-surface">
      <button
        type="button"
        aria-expanded={groupOpen}
        aria-controls={groupId}
        onClick={() => setGroupOpen(!groupOpen)}
        className="press flex min-h-14 w-full items-center gap-3 rounded-card px-3 py-2 text-left"
      >
        <span aria-hidden="true" className="flex shrink-0 -space-x-2">
          {banners.slice(0, 3).map(({ habit }) => (
            <HabitBadge key={habit.id} habit={habit} className="ring-2 ring-surface" />
          ))}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-warn">{title}</span>
          <span className="block truncate text-sm text-ink-muted">
            {banners.map(({ habit }) => habit.name).join(', ')}
          </span>
        </span>
        <Chevron open={groupOpen} />
      </button>
      <div
        id={groupId}
        hidden={!groupOpen}
        className="divide-y divide-line border-t border-line motion-safe:animate-reveal"
      >
        {cards}
      </div>
    </section>
  );
}

interface RecoveryBannerProps extends Recovery {
  today: LocalDate;
  expanded: boolean;
  /** Inside the "habits need you" card: a row, not a card of its own. */
  inGroup: boolean;
  onToggle: () => void;
  onDoIt: () => void;
  onWhatGotInTheWay?: () => void;
}

/**
 * One habit's never-miss-twice card (docs/modules/02-tracker.md §3.5). One line: what it is and
 * which habit, with "Do it" (the 2-minute version) always there. Opened: the message (the 2-minute
 * version, or the recovery action saved with a slip-up) and "What got in the way?", plus, after
 * two misses, ways to redesign the habit or add an if-then plan. Never red, never "failed".
 */
function RecoveryBanner({
  habit,
  state,
  today,
  recoveryAction,
  expanded,
  inGroup,
  onToggle,
  onDoIt,
  onWhatGotInTheWay,
}: RecoveryBannerProps) {
  const panelId = useId();
  const { title, message } = recoveryText(habit, state, today, recoveryAction);
  const twice = state.state === 'missed-twice';
  return (
    <section
      aria-label={`${title}: ${habit.name}`}
      className={
        inGroup
          ? undefined
          : `rounded-card border bg-surface ${twice ? 'border-line' : 'border-warn/40'}`
      }
    >
      <div className="flex items-center gap-2 py-1.5 pr-2 pl-1.5">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={panelId}
          aria-label={`${title} · ${habit.name}`}
          onClick={onToggle}
          className="press flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-control px-1.5 text-left"
        >
          <HabitBadge habit={habit} />
          {/* Two short lines in the space of one row, so the habit's name isn't cut off. */}
          <span className="min-w-0 flex-1">
            <span
              className={`block truncate text-xs font-semibold ${twice ? 'text-brand' : 'text-warn'}`}
            >
              {title}
            </span>
            <span className="block truncate text-sm font-medium text-ink">{habit.name}</span>
          </span>
          <Chevron open={expanded} />
        </button>
        {habit.kind === 'build' && (
          <Button
            onClick={onDoIt}
            aria-label={`Do the 2-minute version of ${habit.name}`}
            className="shrink-0"
          >
            Do it
          </Button>
        )}
      </div>
      <div
        id={panelId}
        hidden={!expanded}
        className="px-4 pb-4 text-sm text-ink motion-safe:animate-reveal"
      >
        <p>{message}</p>
        {(onWhatGotInTheWay || twice) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {onWhatGotInTheWay && (
              <Button
                variant="secondary"
                onClick={onWhatGotInTheWay}
                aria-label={`What got in the way of ${habit.name}?`}
              >
                What got in the way?
              </Button>
            )}
            {twice && (
              <ButtonLink variant="secondary" to={`/habits/${habit.id}/edit`}>
                Redesign the habit
              </ButtonLink>
            )}
            {twice && (
              <ButtonLink variant="ghost" to={habitSectionUrl(habit.id, 'plans')}>
                Add an if-then plan
              </ButtonLink>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/** The habit's emoji (or its colour) in a small circle tinted with its colour. */
function HabitBadge({ habit, className = '' }: { habit: Habit; className?: string }) {
  const colors = HABIT_COLOR_CLASSES[habit.color];
  return (
    <span
      aria-hidden="true"
      className={`grid size-8 shrink-0 place-items-center rounded-full text-base ${colors.soft} ${className}`}
    >
      {habit.icon ?? <span className={`size-2.5 rounded-full ${colors.swatch}`} />}
    </span>
  );
}

function Chevron({ open }: { open: boolean }) {
  return (
    <ChevronDownIcon
      className={`size-4 shrink-0 text-ink-muted motion-safe:transition-transform motion-safe:duration-(--duration-fast) ${
        open ? 'rotate-180' : ''
      }`}
    />
  );
}
