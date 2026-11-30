import { AnimatePresence, m } from 'motion/react';
import { type ReactNode, useCallback, useEffect, useId, useState } from 'react';
import { Button } from '../../components/Button';
import { HABIT_COLOR_CLASSES } from '../../components/habit-colors';
import { Confetti } from '../../components/motion/Confetti';
import { ProgressRing } from '../../components/motion/ProgressRing';
import { DURATION, EASE, SPRING } from '../../components/motion/transitions';
import { SheetFrame } from '../../components/Sheet';
import { haptic } from '../../lib/haptics';
import { MILESTONE_MESSAGES } from './feedback';
import { type MilestoneCelebration, MilestoneContext } from './milestone-context';

/**
 * Milestones on any screen that checks in (Today, a habit's page): `useCelebrateMilestone()` opens
 * the sheet. Each one gets its own key, so a second milestone right after the first is a new sheet.
 */
export function MilestoneProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<(MilestoneCelebration & { key: string }) | null>(null);
  const celebrate = useCallback((celebration: MilestoneCelebration) => {
    setOpen({ ...celebration, key: crypto.randomUUID() });
  }, []);

  return (
    <MilestoneContext value={celebrate}>
      {children}
      <AnimatePresence>
        {open && <MilestoneSheet key={open.key} celebration={open} onClose={() => setOpen(null)} />}
      </AnimatePresence>
    </MilestoneContext>
  );
}

/**
 * A milestone (docs/08-mobile-app-experience.md §4.3 5, docs/modules/02-tracker.md §3.3): the
 * number of votes, large, in a ring that draws itself in the habit's colour, with a burst of
 * confetti and the book-themed message. With reduced motion it's the same card, still.
 */
function MilestoneSheet({
  celebration,
  onClose,
}: {
  celebration: MilestoneCelebration;
  onClose: () => void;
}) {
  const titleId = useId();
  const messageId = useId();
  const { milestone, habit, identity } = celebration;
  const { title, message } = MILESTONE_MESSAGES[milestone];
  const colors = HABIT_COLOR_CLASSES[habit.color];
  useEffect(() => haptic('success'), []);

  return (
    <SheetFrame
      labelledBy={titleId}
      describedBy={messageId}
      onClose={onClose}
      header={
        <div className="flex flex-col items-center px-6 pt-6 pb-2 text-center">
          <span className="relative">
            <ProgressRing
              value={1}
              appear
              size={120}
              thickness={8}
              className={colors.text}
              trackClassName={colors.track}
              transition={{ duration: 0.7, ease: EASE.standard, delay: 0.1 }}
            >
              <m.span
                className="block text-6xl leading-none font-bold tracking-tight text-ink tabular-nums"
                initial={{ scale: 0.4, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ ...SPRING.snappy, delay: 0.15, opacity: { duration: DURATION.fast } }}
              >
                {milestone}
              </m.span>
            </ProgressRing>
            <Confetti />
          </span>
          <h2 id={titleId} className="mt-4 text-title-2">
            {title}
          </h2>
          <p className="mt-1 text-sm text-ink-muted">
            {habit.icon && <span aria-hidden="true">{habit.icon} </span>}
            {habit.name}
            {identity && ` · ${identity}`}
          </p>
        </div>
      }
    >
      <p id={messageId} className="text-center text-ink">
        {message}
      </p>
      <Button onClick={onClose} className="mt-5 min-h-12 w-full rounded-card">
        Keep going
      </Button>
    </SheetFrame>
  );
}
