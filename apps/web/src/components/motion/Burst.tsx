import { useReducedMotion } from 'motion/react';
import type { CSSProperties } from 'react';
import { DURATION } from './transitions';
import { useGoneAfter } from './useGoneAfter';

const COUNT = 10;
/** s. It starts as the button begins to fill. */
const DELAY = 0.08;

/** Evenly around the circle, alternating far / near and large / small, so it reads as a burst. */
const PARTICLES = Array.from({ length: COUNT }, (_, index) => {
  const angle = (index / COUNT) * Math.PI * 2 - Math.PI / 2;
  const far = index % 2 === 0;
  const [from, to] = [22, far ? 44 : 36];
  return {
    from: { x: Math.cos(angle) * from, y: Math.sin(angle) * from },
    to: { x: Math.cos(angle) * to, y: Math.sin(angle) * to },
    size: far ? 6 : 4,
  };
});

/**
 * A small burst of particles out of a round button (docs/08-mobile-app-experience.md §4.3): a
 * check-in landing. It draws in `currentColor`, so give it the habit's `text-*` class, and put it
 * first in the button so the particles come out from under it. Mount it again (a new `key`) for
 * another burst. Nothing with reduced motion. Only decoration: it's hidden from screen readers.
 *
 * A CSS animation (`animate-burst` in styles/index.css), each particle's path in custom
 * properties: it runs on the compositor, while the screen re-renders for the check-in.
 */
export function Burst({ className = '' }: { className?: string }) {
  const reduceMotion = useReducedMotion();
  const done = useGoneAfter(DURATION.burst + DELAY);
  if (reduceMotion || done) return null;
  return (
    <span
      aria-hidden="true"
      data-burst=""
      className={`pointer-events-none absolute inset-0 ${className}`}
    >
      {PARTICLES.map(({ from, to, size }, index) => (
        <span
          key={index}
          className="absolute top-1/2 left-1/2 rounded-full bg-current opacity-0 motion-safe:animate-burst"
          style={
            {
              width: size,
              height: size,
              marginLeft: -size / 2,
              marginTop: -size / 2,
              '--burst-from-x': `${from.x}px`,
              '--burst-from-y': `${from.y}px`,
              '--burst-to-x': `${to.x}px`,
              '--burst-to-y': `${to.y}px`,
              animationDelay: `${DELAY}s`,
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}
