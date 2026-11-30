import { AnimatePresence, m, useReducedMotion, type Variants } from 'motion/react';
import { useState } from 'react';
import { DURATION, EASE } from './transitions';

/** Up when the number grows (the new one rolls in from below), down when it shrinks (an undo). */
const ROLL: Variants = {
  enter: (direction: number) => ({ y: `${direction * 100}%`, opacity: 0 }),
  shown: { y: '0%', opacity: 1 },
  leave: (direction: number) => ({ y: `${direction * -100}%`, opacity: 0 }),
};

/**
 * A number that rolls to its new value (docs/08-mobile-app-experience.md §4.3, §4.9): a streak
 * going 🔥 5 → 6, today's progress 1/5 → 2/5. It rolls the other way when the number goes down,
 * so an undo plays it backwards. With reduced motion it changes at once.
 *
 * With `appear`, the first number rolls up into place too (a habit page's stats on first view),
 * after `delay` seconds, so a row of numbers can come in one after another.
 *
 * Only a picture of the number: keep the words for screen readers next to it (the streak's
 * "6-day streak", "2 of 5 done today"), because a number that changes under the reader is noise.
 */
export function AnimatedNumber({
  value,
  appear = false,
  delay = 0,
}: {
  value: number;
  appear?: boolean;
  /** Seconds before the first number rolls in (with `appear`). Later changes roll at once. */
  delay?: number;
}) {
  const reduceMotion = useReducedMotion();
  // Which way it last moved: worked out when the value changes, from the one shown before.
  const [shown, setShown] = useState({ value, direction: 1, first: true });
  if (shown.value !== value) {
    setShown({ value, direction: value > shown.value ? 1 : -1, first: false });
  }

  return (
    // Both numbers share one grid cell while one leaves, so neither moves the other. (Not
    // AnimatePresence's popLayout: it adds a style sheet to the page for each change, and the
    // whole page's styles are worked out again, twice per check-in.)
    <span className="inline-grid overflow-hidden tabular-nums">
      <AnimatePresence initial={appear} custom={shown.direction}>
        <m.span
          key={value}
          custom={shown.direction}
          variants={ROLL}
          initial="enter"
          animate="shown"
          exit="leave"
          transition={
            reduceMotion
              ? { duration: 0 }
              : {
                  duration: DURATION.number,
                  ease: EASE.standard,
                  delay: shown.first ? delay : 0,
                }
          }
          className="[grid-area:1/1]"
        >
          {value}
        </m.span>
      </AnimatePresence>
    </span>
  );
}
