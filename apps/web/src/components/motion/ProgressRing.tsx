import { m, type Transition, useReducedMotion } from 'motion/react';
import type { ReactNode } from 'react';
import { SPRING } from './transitions';

interface ProgressRingProps {
  /** How full the ring is, from 0 to 1 (clamped). */
  value: number;
  /** Diameter, in px. */
  size: number;
  /** Stroke width, in px. */
  thickness: number;
  /** The filled arc's colour, as a `text-*` class (the ring draws with `currentColor`). */
  className?: string;
  /** The track's colour (a `text-*` class), or `null` for no track. */
  trackClassName?: string | null;
  /** A dashed track, for a day that hasn't come yet. */
  dashedTrack?: boolean;
  /** How the arc moves to a new value (a spring by default). Reduced motion: at once. */
  transition?: Transition;
  /** Draw the arc in when the ring appears, instead of showing it at its value straight away. */
  appear?: boolean;
  /** In the middle of the ring. */
  children?: ReactNode;
}

/**
 * A ring that fills clockwise from 12 o'clock (docs/08-mobile-app-experience.md §4.2): Today's
 * progress, a day in the week strip, a check button, a counted habit's value. It springs to a new
 * value (or follows `transition`), and with reduced motion it changes at once. It's only a picture (`aria-hidden`): the text next to it
 * says the same thing for screen readers.
 */
export function ProgressRing({
  value,
  size,
  thickness,
  className,
  trackClassName = 'text-line',
  dashedTrack = false,
  transition = SPRING.gentle,
  appear = false,
  children,
}: ProgressRingProps) {
  const reduceMotion = useReducedMotion();
  const fraction = Math.min(Math.max(Number.isFinite(value) ? value : 0, 0), 1);
  const circle = { cx: size / 2, cy: size / 2, r: (size - thickness) / 2, strokeWidth: thickness };
  return (
    <span
      aria-hidden="true"
      className="relative inline-grid shrink-0 place-items-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        fill="none"
        stroke="currentColor"
        className="absolute inset-0 -rotate-90"
      >
        {trackClassName !== null && (
          <circle
            {...circle}
            className={trackClassName}
            strokeDasharray={dashedTrack ? `${thickness / 2} ${thickness * 1.25}` : undefined}
            strokeLinecap={dashedTrack ? 'round' : undefined}
          />
        )}
        <m.circle
          {...circle}
          className={className}
          strokeLinecap="round"
          initial={appear ? { pathLength: 0, opacity: 0 } : false}
          // An empty ring has no arc at all (a round cap would still draw a dot).
          animate={{ pathLength: fraction, opacity: fraction > 0 ? 1 : 0 }}
          transition={reduceMotion ? { duration: 0 } : transition}
        />
      </svg>
      {children !== undefined && <span className="relative">{children}</span>}
    </span>
  );
}
