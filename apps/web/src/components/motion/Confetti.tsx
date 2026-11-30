import { useReducedMotion } from 'motion/react';
import type { CSSProperties } from 'react';
import { DURATION } from './transitions';
import { useGoneAfter } from './useGoneAfter';

/** The habit colours (design tokens), so the confetti matches the app in both themes. */
const COLORS = [
  'bg-habit-teal',
  'bg-habit-amber',
  'bg-habit-pink',
  'bg-habit-blue',
  'bg-habit-violet',
  'bg-habit-green',
  'bg-habit-orange',
];

const COUNT = 28;

/** A repeatable "random" number in [0, 1) for piece `index` (no Math.random: same every time). */
const noise = (index: number, salt: number) => {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
};

/**
 * Thrown up and out in a fan, then falling: each piece has its own angle, height, spin and
 * timing. Everything ends within `DURATION.celebrate` (1.2 s, §3 principle 4).
 */
const PIECES = Array.from({ length: COUNT }, (_, index) => {
  // Between 200° and 340° (up and to the sides), spread evenly with a little jitter.
  const angle = ((200 + (140 * (index + noise(index, 1))) / COUNT) * Math.PI) / 180;
  const reach = 70 + noise(index, 2) * 90;
  const duration = 0.85 + noise(index, 3) * 0.3;
  return {
    color: COLORS[index % COLORS.length]!,
    x: Math.cos(angle) * reach,
    peak: Math.sin(angle) * reach,
    fall: 60 + noise(index, 4) * 80,
    spin: (noise(index, 5) > 0.5 ? 1 : -1) * (240 + noise(index, 6) * 360),
    wide: noise(index, 7) > 0.5,
    delay: noise(index, 8) * (DURATION.celebrate - duration),
    duration,
  };
});

/**
 * A short burst of confetti (docs/08-mobile-app-experience.md §4.3): the day completed, a
 * milestone. It bursts from the middle of its parent (give the parent `position: relative`) and
 * never takes a tap. Mount it again (a new `key`) for another burst. Nothing with reduced motion,
 * and hidden from screen readers: the words next to it say what happened.
 *
 * A CSS animation (`animate-confetti` in styles/index.css), each piece's path in custom
 * properties: it runs on the compositor, with no JavaScript per frame, while the screen updates.
 */
export function Confetti() {
  const reduceMotion = useReducedMotion();
  const done = useGoneAfter(DURATION.celebrate);
  if (reduceMotion || done) return null;
  return (
    <span
      aria-hidden="true"
      data-confetti=""
      className="pointer-events-none absolute top-1/2 left-1/2 z-10 size-0"
    >
      {PIECES.map((piece, index) => (
        <span
          key={index}
          className={`absolute -top-1 -left-0.5 rounded-[1px] opacity-0 motion-safe:animate-confetti ${piece.color} ${
            piece.wide ? 'h-1.5 w-2.5' : 'h-2.5 w-1.5'
          }`}
          style={
            {
              '--confetti-x': `${piece.x}px`,
              '--confetti-peak': `${piece.peak}px`,
              '--confetti-fall': `${piece.fall}px`,
              '--confetti-spin': `${piece.spin}deg`,
              animationDuration: `${piece.duration}s`,
              animationDelay: `${piece.delay}s`,
            } as CSSProperties
          }
        />
      ))}
    </span>
  );
}
