import type { Consistency, HabitColor, HabitStats } from '@habit/shared';
import type { ReactNode } from 'react';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';
import { AnimatedNumber } from '../../components/motion/AnimatedNumber';

const percentOf = (rate: number | null) => (rate === null ? null : Math.round(rate * 100));
const percent = (rate: number | null) => (rate === null ? '–' : `${percentOf(rate)}%`);
const units = (count: number, unit: 'day' | 'week') => `${unit}${count === 1 ? '' : 's'}`;

function split({ full, minimum, due }: Consistency): string {
  if (due === 0) return 'Nothing due yet';
  return `${full} full · ${minimum} minimum`;
}

/** Seconds between one tile's number and the next on first view. */
const STAGGER = 0.06;

interface StatTilesProps {
  stats: HabitStats;
  /** The identity its completions vote for. */
  identity?: string;
  color: HabitColor;
  /** The numbers roll up into place, one tile after another (the page's first view). */
  appear?: boolean;
}

/**
 * The habit's numbers as tiles (docs/modules/02-tracker.md §3.4, docs/08-mobile-app-experience.md
 * §4.5). Consistency and recovery come first, larger and in the habit's colour: they're the
 * headline metrics, so one bad day never feels like starting over (Goodhart's Law). Then the
 * streaks, and the votes for the identity. Each number rolls to its new value when a day is edited.
 */
export function StatTiles({ stats, identity, color, appear = false }: StatTilesProps) {
  const { consistency, recovery, streakUnit } = stats;
  const headline = HABIT_COLOR_CLASSES[color].text;
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-6">
      <Tile
        index={0}
        appear={appear}
        wide
        label="Consistency, 30 days"
        value={percentOf(consistency.last30.rate)}
        suffix="%"
        text={percent(consistency.last30.rate)}
        tone={headline}
        detail={
          <>
            {split(consistency.last30)}
            <br />7 days {percent(consistency.last7.rate)} · All time{' '}
            {percent(consistency.allTime.rate)}
          </>
        }
      />
      <Tile
        index={1}
        appear={appear}
        wide
        label="Recovery rate"
        value={percentOf(recovery.rate)}
        suffix="%"
        text={percent(recovery.rate)}
        tone={headline}
        detail={
          recovery.misses === 0
            ? 'No misses to bounce back from'
            : `${recovery.recoveries} of ${recovery.misses} misses followed by a completion`
        }
      />
      <Tile
        index={2}
        appear={appear}
        label="Current streak"
        prefix="🔥"
        value={stats.currentStreak}
        suffix={units(stats.currentStreak, streakUnit)}
        text={`${stats.currentStreak} ${units(stats.currentStreak, streakUnit)}`}
      />
      <Tile
        index={3}
        appear={appear}
        label="Best streak"
        value={stats.bestStreak}
        suffix={units(stats.bestStreak, streakUnit)}
        text={`${stats.bestStreak} ${units(stats.bestStreak, streakUnit)}`}
      />
      <Tile
        index={4}
        appear={appear}
        label="Votes"
        value={stats.votes}
        text={String(stats.votes)}
        detail={identity ? `for ${identity}` : 'Every completion counts'}
        className="col-span-2"
      />
    </dl>
  );
}

interface TileProps {
  index: number;
  appear: boolean;
  label: string;
  /** The number (it rolls when it changes), or null when there's none yet ("–"). */
  value: number | null;
  prefix?: string;
  /** After the number: "%", " days". */
  suffix?: string;
  /** The value in words, for screen readers (the rolling number is only a picture). */
  text: string;
  detail?: ReactNode;
  /** The two headline tiles: half the row each, the number larger. */
  wide?: boolean;
  /** The number's colour (the headline tiles': the habit's). */
  tone?: string;
  className?: string;
}

function Tile({
  index,
  appear,
  label,
  value,
  prefix,
  suffix,
  text,
  detail,
  wide = false,
  tone = '',
  className = '',
}: TileProps) {
  return (
    <div
      className={`rounded-card border border-line bg-surface p-4 ${
        wide ? 'sm:col-span-3' : 'sm:col-span-2'
      } ${className}`}
    >
      <dt className="text-xs font-medium text-ink-muted">{label}</dt>
      <dd className="mt-1">
        <span
          aria-hidden="true"
          className={`flex items-baseline gap-1 font-bold tracking-tight ${
            wide ? 'text-4xl' : 'text-2xl'
          } ${tone}`}
        >
          {prefix && <span className="text-[0.8em]">{prefix}</span>}
          {value === null ? (
            '–'
          ) : (
            <span className="inline-flex items-baseline">
              <AnimatedNumber value={value} appear={appear} delay={index * STAGGER} />
              {suffix === '%' && <span>%</span>}
            </span>
          )}
          {value !== null && suffix && suffix !== '%' && (
            <span className="text-sm font-medium text-ink-muted">{suffix}</span>
          )}
        </span>
        <span className="sr-only">{text}</span>
      </dd>
      {detail && <dd className="mt-1 text-xs text-ink-muted">{detail}</dd>}
    </div>
  );
}
