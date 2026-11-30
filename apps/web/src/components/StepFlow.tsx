import { AnimatePresence, m, useIsPresent, type Variants } from 'motion/react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { ActionBar } from './ActionBar';
import { Button } from './Button';
import { stepDirection } from './motion/gestures';
import { TRANSITION } from './motion/transitions';

export interface FlowStep<Id extends string = string> {
  id: Id;
  /** Its name: the step's heading, and its segment's label in the progress. */
  title: string;
}

export interface StepFlowProps<Id extends string> {
  /** The progress's name, e.g. "Designer steps". */
  label: string;
  steps: readonly FlowStep<Id>[];
  step: Id;
  /**
   * Jump to a step from the progress (any step up to `reached`): its segments are then buttons.
   * Leave it out for a flow that only goes forward and back: the progress is then a picture.
   */
  onSelectStep?: (id: Id) => void;
  /** The furthest step reached, as an index (defaults to the current one). */
  reached?: number;
  /** Under the heading: what the step asks. */
  description?: ReactNode;
  /** h2 on a page (under the flow's h1), h3 in a sheet (under its title). */
  headingLevel?: 2 | 3;
  /** The step's content. */
  children: ReactNode;
  /** After the step, above the buttons: a problem saving. */
  footer?: ReactNode;
  /** The main button (Next, or the last step's Save). It submits the form, so Enter does too. */
  onNext: () => void;
  nextLabel?: string;
  /** Back to the previous step. On the first step Back is disabled, unless there's `onCancel`. */
  onBack: () => void;
  /** On the first step, the left button cancels the flow instead (the slip-up sheet). */
  onCancel?: () => void;
  cancelLabel?: string;
  /** While the flow finishes (a save's success animation): nothing in it responds. */
  finishing?: boolean;
}

/**
 * A focused task in steps (docs/08-mobile-app-experience.md §4.6): the Designer, the slip-up flow,
 * and Phase 5's weekly review. It shows a segmented progress ("Step 3 of 9"), the step with its
 * heading, and Back · Next in an ActionBar (pinned above the keyboard in a FlowLayout, a plain row
 * in a sheet). Moving on slides the next step in from the right, going back from the left; with
 * reduced motion it fades. The step that leaves is inert and hidden from screen readers at once,
 * and focus moves to the new step's heading.
 *
 * It's controlled: the screen keeps the step (and validates before moving on). The form's submit
 * is Next, so Enter in a field moves on too.
 */
export function StepFlow<Id extends string>({
  label,
  steps,
  step,
  onSelectStep,
  reached,
  description,
  headingLevel = 2,
  children,
  footer,
  onNext,
  nextLabel = 'Next',
  onBack,
  onCancel,
  cancelLabel = 'Cancel',
  finishing = false,
}: StepFlowProps<Id>) {
  const index = Math.max(
    steps.findIndex((item) => item.id === step),
    0,
  );
  // Which way the step that comes in slides, worked out when the step changes. `moved`: the first
  // step on screen keeps focus where it is; later ones take it.
  const [shown, setShown] = useState({ index, direction: 0, moved: false });
  if (shown.index !== index) {
    setShown({ index, direction: stepDirection(shown.index, index), moved: true });
  }
  const current = steps[index]!;
  const first = index === 0;

  return (
    <div className="flex flex-col gap-5" inert={finishing || undefined}>
      <StepProgress
        label={label}
        steps={steps}
        index={index}
        reached={Math.max(reached ?? index, index)}
        onSelect={onSelectStep}
      />
      <form
        noValidate
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          onNext();
        }}
      >
        {/* The two steps share one cell while one slides out and the other in. `clip` (not a
            scroll container) keeps the page from widening; the padding leaves room for focus rings. */}
        <div className="-mx-2 grid overflow-x-clip px-2">
          <AnimatePresence initial={false} custom={shown.direction}>
            <StepPanel
              key={current.id}
              title={current.title}
              description={description}
              headingLevel={headingLevel}
              direction={shown.direction}
              focusOnShow={shown.moved}
            >
              {children}
            </StepPanel>
          </AnimatePresence>
        </div>
        {footer}
        <ActionBar>
          {first && onCancel ? (
            <Button variant="ghost" onClick={onCancel}>
              {cancelLabel}
            </Button>
          ) : (
            <Button variant="ghost" disabled={first} onClick={onBack}>
              Back
            </Button>
          )}
          <Button type="submit">{nextLabel}</Button>
        </ActionBar>
      </form>
    </div>
  );
}

/** The next step comes in from the side it's on, the last one leaves the other way (parallax). */
const SLIDE: Variants = {
  enter: (direction: number) => ({ x: `${direction * 30}%`, opacity: 0 }),
  shown: { x: '0%', opacity: 1, transition: TRANSITION.enter },
  leave: (direction: number) => ({
    x: `${direction * -12}%`,
    opacity: 0,
    transition: TRANSITION.exit,
  }),
};

function StepPanel({
  title,
  description,
  headingLevel,
  direction,
  focusOnShow,
  children,
}: {
  title: string;
  description: ReactNode;
  headingLevel: 2 | 3;
  direction: number;
  focusOnShow: boolean;
  children: ReactNode;
}) {
  const isPresent = useIsPresent();
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [focus] = useState(focusOnShow);
  const Heading = headingLevel === 2 ? 'h2' : 'h3';

  // A new step: the screen reader (and the keyboard) start at its heading, at the top.
  useEffect(() => {
    const node = heading.current;
    if (!focus || !node) return;
    node.focus({ preventScroll: true });
    const sheet = node.closest('[data-sheet-body]');
    if (sheet) sheet.scrollTop = 0;
    else window.scrollTo?.({ top: 0 });
  }, [focus]);

  return (
    <m.section
      aria-labelledby={headingId}
      custom={direction}
      variants={SLIDE}
      initial="enter"
      animate="shown"
      exit="leave"
      // The step leaving is gone for screen readers, the keyboard and taps straight away.
      inert={!isPresent}
      aria-hidden={isPresent ? undefined : true}
      className={`flex min-w-0 flex-col gap-5 [grid-area:1/1] ${isPresent ? '' : 'pointer-events-none'}`}
    >
      <div>
        <Heading
          id={headingId}
          ref={heading}
          tabIndex={-1}
          className={`outline-none ${headingLevel === 2 ? 'text-title-2' : 'text-headline'}`}
        >
          {title}
        </Heading>
        {description && <div className="mt-1 text-sm text-ink-muted">{description}</div>}
      </div>
      {children}
    </m.section>
  );
}

interface StepProgressProps<Id extends string> {
  label: string;
  steps: readonly FlowStep<Id>[];
  index: number;
  reached: number;
  onSelect?: (id: Id) => void;
}

/**
 * The segmented progress (▰▰▰▱▱▱): one segment per step, filled up to the current one, and
 * "Step 3 of 9". With `onSelect`, each segment is a 44 px button ("3. Obvious") that jumps to its
 * step, once reached.
 */
export function StepProgress<Id extends string>({
  label,
  steps,
  index,
  reached,
  onSelect,
}: StepProgressProps<Id>) {
  const count = (
    <p className="shrink-0 text-xs font-medium text-ink-muted tabular-nums">
      Step {index + 1} of {steps.length}
    </p>
  );
  const bar = (i: number) => (
    <span
      aria-hidden="true"
      className="relative block h-1.5 w-full overflow-hidden rounded-full bg-line"
    >
      <span
        className={`absolute inset-0 origin-left rounded-full transition-[scale,background-color] duration-(--duration-base) ease-standard ${
          i <= index
            ? 'scale-x-100 bg-brand'
            : i <= reached
              ? 'scale-x-100 bg-brand/35'
              : 'scale-x-0 bg-brand'
        }`}
      />
    </span>
  );

  if (!onSelect) {
    return (
      <div className="flex items-center gap-3">
        <div aria-hidden="true" className="flex flex-1 gap-1">
          {steps.map((item, i) => (
            <span key={item.id} className="flex-1">
              {bar(i)}
            </span>
          ))}
        </div>
        {count}
      </div>
    );
  }

  return (
    <nav aria-label={label} className="-my-3 flex items-center gap-3">
      <ol className="flex flex-1">
        {steps.map((item, i) => {
          const name = `${i + 1}. ${item.title}`;
          return (
            <li key={item.id} className="flex-1">
              <button
                type="button"
                aria-label={name}
                title={name}
                disabled={i > reached}
                aria-current={i === index ? 'step' : undefined}
                onClick={() => onSelect(item.id)}
                className="press grid h-11 w-full place-items-center px-0.5 disabled:cursor-not-allowed"
              >
                {bar(i)}
              </button>
            </li>
          );
        })}
      </ol>
      {count}
    </nav>
  );
}
