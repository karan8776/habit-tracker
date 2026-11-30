import type { Transition } from 'motion/react';

/*
 * Motion presets (docs/08-mobile-app-experience.md §4.9), so every screen moves the same way.
 * The durations and curves match the CSS tokens in styles/index.css (--duration-*, --ease-*).
 */

/** Seconds, as Motion expects. */
export const DURATION = {
  press: 0.1,
  fast: 0.15,
  base: 0.25,
  slow: 0.3,
  number: 0.4,
  /** Particles coming out of a check button. */
  burst: 0.6,
  /** The longest a celebration may last (confetti), §3 principle 4. */
  celebrate: 1.2,
} as const;

export const EASE = {
  /** Most UI changes. */
  standard: [0.2, 0, 0, 1],
  /** Things arriving on screen. */
  enter: [0.05, 0.7, 0.1, 1],
  /** Things leaving the screen. */
  exit: [0.3, 0, 0.8, 0.15],
} as const;

/** Springs for gestures and things that follow the finger. */
export const SPRING = {
  /** Sheets sliding up, and back after a drag. */
  sheet: { type: 'spring', stiffness: 400, damping: 35 },
  /** Small snappy movements: a toggle, a pill under the active tab. */
  snappy: { type: 'spring', stiffness: 500, damping: 30 },
  /** Larger, softer movements: a card settling after a swipe. */
  gentle: { type: 'spring', stiffness: 260, damping: 26 },
  /**
   * Back to rest without overshooting (critically damped): a swiped card returning to its place
   * must not swing past it, or the other side's actions would flash.
   */
  settle: { type: 'spring', stiffness: 400, damping: 40 },
} as const satisfies Record<string, Transition>;

export const TRANSITION = {
  fast: { duration: DURATION.fast, ease: EASE.standard },
  base: { duration: DURATION.base, ease: EASE.standard },
  enter: { duration: DURATION.base, ease: EASE.enter },
  exit: { duration: DURATION.fast, ease: EASE.exit },
} as const satisfies Record<string, Transition>;
