import { m } from 'motion/react';
import { type ReactNode, useEffect, useRef } from 'react';
import { haptic } from '../../lib/haptics';
import { DURATION, EASE, SPRING, TRANSITION } from './transitions';

/** s. How long the overlay shows before the flow moves on (§3 principle 4: short). */
const SUCCESS_SECONDS = 0.9;

interface SuccessOverlayProps {
  /** "Habit saved". */
  title: string;
  /** Under it: what was saved ("🏃 Morning run"). */
  detail?: ReactNode;
  /** The disc's colour (a `bg-*` class: the habit's colour). */
  discClassName?: string;
  /** Called once it has played, to move on. */
  onDone: () => void;
}

/**
 * A flow's moment of success (docs/08-mobile-app-experience.md §4.6): over the screen, a disc in
 * the habit's colour springs up, its check mark draws itself, with a success haptic, then the flow
 * moves on. It's only a picture (the next screen says it's saved, to screen readers too), and it
 * lasts under a second. Show it only when `useSuccessAnimation()` says so.
 */
export function SuccessOverlay({
  title,
  detail,
  discClassName = 'bg-brand',
  onDone,
}: SuccessOverlayProps) {
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    haptic('success');
    const timer = setTimeout(() => done.current(), SUCCESS_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <m.div
      aria-hidden="true"
      className="fixed inset-0 z-30 grid place-items-center bg-canvas/80 backdrop-blur-sm"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: TRANSITION.exit }}
      transition={TRANSITION.fast}
    >
      <div className="flex flex-col items-center px-6 text-center">
        <m.span
          className={`grid size-24 place-items-center rounded-full text-on-brand shadow-raised ${discClassName}`}
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ ...SPRING.snappy, opacity: { duration: DURATION.fast } }}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-12"
          >
            <m.path
              d="m5 12.5 4.5 4.5L19 7.5"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.35, ease: EASE.enter, delay: 0.15 }}
            />
          </svg>
        </m.span>
        <m.p
          className="mt-4 text-title-2"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ ...TRANSITION.enter, delay: 0.2 }}
        >
          {title}
        </m.p>
        {detail && (
          <m.p
            className="mt-1 text-sm text-ink-muted"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ ...TRANSITION.enter, delay: 0.3 }}
          >
            {detail}
          </m.p>
        )}
      </div>
    </m.div>
  );
}
