import { m, type MotionValue, useTransform } from 'motion/react';
import type { ComponentType, SVGProps } from 'react';
import type { PullPhase } from '../lib/usePullToRefresh';
import { PULL_MAX_PX, PULL_REFRESH_PX } from './motion/gestures';

export interface PullResult {
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** A `text-*` class for the icon. */
  tone: string;
}

interface PullIndicatorProps {
  distance: MotionValue<number>;
  phase: PullPhase;
  /** What to show once it's done. */
  result?: PullResult;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
}

/**
 * The indicator of `usePullToRefresh` (docs/08-mobile-app-experience.md §2): a round button-like
 * disc that comes down from under the top of the screen with the finger, its arrow turning as it
 * goes, coloured once letting go would refresh. It spins while refreshing, then says how it went
 * ("✓ Synced") and goes back up. Screen readers hear only the result.
 */
export function PullIndicator({ distance, phase, result, Icon }: PullIndicatorProps) {
  const opacity = useTransform(distance, [0, PULL_REFRESH_PX / 2, PULL_REFRESH_PX], [0, 0.6, 1]);
  const rotate = useTransform(distance, [0, PULL_MAX_PX], [0, 300]);
  const done = phase === 'done' && result;
  // Under the finger it follows it at once; let go, it eases to where it goes next.
  const following = phase === 'pulling' || phase === 'armed';

  return (
    <>
      {/* data-pull-to-refresh: the page has its own pull, so the browser's is off (index.css). */}
      <div
        data-pull-to-refresh=""
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)-3rem)] z-30 flex justify-center md:left-60"
      >
        <m.div
          style={{ y: distance, opacity }}
          className={`flex h-10 min-w-10 items-center justify-center gap-1.5 rounded-full border border-line bg-surface text-sm font-medium text-ink shadow-overlay ${
            done ? 'px-3' : ''
          } ${
            following
              ? ''
              : 'motion-safe:transition-[transform,opacity] motion-safe:duration-(--duration-base) motion-safe:ease-standard'
          }`}
        >
          {done ? (
            <>
              <result.Icon className={`size-4 shrink-0 ${result.tone}`} />
              {result.label}
            </>
          ) : (
            <m.span style={phase === 'refreshing' ? undefined : { rotate }} className="grid">
              <Icon
                className={`size-5 transition-colors duration-(--duration-fast) ${
                  phase === 'armed' || phase === 'refreshing' ? 'text-brand' : 'text-ink-muted'
                } ${phase === 'refreshing' ? 'animate-spin motion-reduce:animate-none' : ''}`}
              />
            </m.span>
          )}
        </m.div>
      </div>
      <p role="status" className="sr-only">
        {done ? result.label : ''}
      </p>
    </>
  );
}
