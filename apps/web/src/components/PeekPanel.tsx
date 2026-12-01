import {
  animate,
  m,
  type PanInfo,
  useDragControls,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import {
  type PointerEvent,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { haptic } from '../lib/haptics';
import { ChevronUpIcon } from './icons';
import { peekDragOutcome } from './motion/gestures';
import { SPRING } from './motion/transitions';

/** px. How much of the panel shows while it's closed: its handle (also the 52px in its classes and `bottom-toasts`). */
export const PEEK_PX = 52;

interface PeekPanelProps {
  /** The handle's name ("Preview"); it says whether it's open with aria-expanded. */
  label: string;
  /** What the handle shows next to the label (the habit's name). */
  summary?: ReactNode;
  /** The panel's content, always in the page (it has its own name, e.g. a region). */
  children: ReactNode;
}

/**
 * A panel that peeks at the bottom of a focused flow, just above its ActionBar
 * (docs/08-mobile-app-experience.md §4.6): the Designer's Habit Card preview. Drag its handle up
 * (a quarter of the way, or a flick) or tap it to open it, drag it down or tap it again to close
 * it; Escape, a tap above it and moving focus back to the form close it too. While a text field
 * has focus (the keyboard is up on a phone) it slides away, so the field keeps the room.
 *
 * Its content is always there for screen readers, open or not; opening only shows it. Phones
 * only: on larger screens show the content inline instead.
 */
export function PeekPanel({ label, summary, children }: PeekPanelProps) {
  const reduceMotion = useReducedMotion();
  const panelId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [height, setHeight] = useState(0);
  // How far the panel moves up from closed (only the handle showing) to open.
  const travel = Math.max(height - PEEK_PX, 0);
  // Up from closed, in px (open: -travel). Closed is where CSS puts the panel (`translate`), so
  // it's right from the first paint, before Motion has loaded or the panel has been measured.
  const y = useMotionValue(0);
  const controls = useDragControls();
  // A drag ends with a click on the handle: that click mustn't toggle it again.
  const dragged = useRef(false);
  const scrim = useTransform(y, [-Math.max(travel, 1), 0], [1, 0]);

  // The content grows as the design does: follow its height.
  useLayoutEffect(() => {
    const node = panel.current;
    if (!node) return;
    const measure = () => setHeight(node.offsetHeight);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  // Opened or closed: spring there. Resized while open: stay open, without a jump.
  const rest = open ? -travel : 0;
  const was = useRef(open);
  useLayoutEffect(() => {
    const toggled = was.current !== open;
    was.current = open;
    if (toggled && !reduceMotion) animate(y, rest, SPRING.sheet);
    else y.jump(rest);
  }, [open, rest, reduceMotion, y]);

  // Open: Escape closes it, and so does focus going back to the form behind it.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) setOpen(false);
    };
    const onFocusIn = (event: FocusEvent) => {
      if (!panel.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusin', onFocusIn);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusin', onFocusIn);
    };
  }, [open]);

  const startDrag = (event: PointerEvent<HTMLElement>) => {
    dragged.current = false;
    controls.start(event);
  };

  const endDrag = (_event: unknown, info: PanInfo) => {
    const outcome = peekDragOutcome({
      offset: info.offset.y,
      velocity: info.velocity.y,
      travel,
      open,
    });
    const next = outcome === 'open';
    if (next !== open) {
      haptic();
      setOpen(next);
    } else if (!reduceMotion) {
      animate(y, rest, SPRING.sheet);
    } else {
      y.jump(rest);
    }
  };

  return (
    // From the top of the screen to the top of the ActionBar, clipping the closed panel so none
    // of it shows through the bar's translucent background.
    <div
      data-peek=""
      className="away-while-typing pointer-events-none fixed inset-x-0 top-0 bottom-above-action-bar z-10 overflow-hidden"
    >
      <m.div
        aria-hidden="true"
        className={`absolute inset-0 bg-ink/40 ${open ? 'pointer-events-auto' : ''}`}
        style={{ opacity: scrim }}
        onClick={() => setOpen(false)}
      />
      <m.div
        ref={panel}
        drag="y"
        dragListener={false}
        dragControls={controls}
        dragConstraints={{ top: -travel, bottom: 0 }}
        dragElastic={0}
        dragMomentum={false}
        onDragStart={() => {
          dragged.current = true;
        }}
        onDragEnd={endDrag}
        style={{ y }}
        className="pointer-events-auto absolute inset-x-0 bottom-0 flex max-h-[70dvh] translate-y-[calc(100%-52px)] flex-col rounded-t-sheet border border-b-0 border-line bg-surface-muted shadow-overlay"
      >
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onPointerDown={startDrag}
          onClick={() => {
            if (dragged.current) {
              dragged.current = false;
              return;
            }
            setOpen((value) => !value);
          }}
          className="flex shrink-0 cursor-grab touch-none flex-col items-stretch px-4 pt-1.5 pb-2 text-left select-none active:cursor-grabbing"
          style={{ height: PEEK_PX }}
        >
          <span aria-hidden="true" className="mx-auto h-1.5 w-9 shrink-0 rounded-full bg-line" />
          <span className="mt-1.5 flex min-w-0 items-center gap-2">
            <span className="text-xs font-semibold tracking-wide text-ink-muted uppercase">
              {label}
            </span>
            {summary && (
              <span aria-hidden="true" className="min-w-0 flex-1 truncate text-sm font-medium">
                {summary}
              </span>
            )}
            <ChevronUpIcon
              className={`ml-auto size-5 shrink-0 text-ink-muted transition-transform duration-(--duration-base) ease-standard ${
                open ? 'rotate-180' : ''
              }`}
            />
          </span>
        </button>
        <div
          id={panelId}
          // Closed, only the handle shows: the content can't be reached by Tab (a scroller can be).
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- a scroll region must be focusable so the keyboard can scroll it
          tabIndex={open ? 0 : -1}
          className="min-h-0 overflow-y-auto overscroll-contain px-3 pb-3 focus-visible:-outline-offset-2"
        >
          {children}
        </div>
      </m.div>
    </div>
  );
}
