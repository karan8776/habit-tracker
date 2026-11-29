import {
  m,
  type PanInfo,
  useDragControls,
  useIsPresent,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from 'motion/react';
import { type PointerEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { haptic } from '../lib/haptics';
import { SM_UP, useMediaQuery } from '../lib/useMediaQuery';
import { useKeyboardInset } from '../lib/useKeyboardInset';
import { FlowContext } from './flow-context';
import { CloseIcon } from './icons';
import { sheetDragOutcome } from './motion/gestures';
import { SPRING, TRANSITION } from './motion/transitions';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface OpenSheet {
  panel: HTMLElement;
  /** Where focus goes back to when it closes. */
  opener: HTMLElement | null;
}

/** The sheets on screen, the topmost last: only it answers Escape and Tab. */
const openSheets: OpenSheet[] = [];

/** What had focus when a sheet was opened, and the sheet it was in, if any. */
interface Origin {
  active: HTMLElement | null;
  sheet: OpenSheet | undefined;
}

function originOf(active: Element | null): Origin {
  return {
    active: active instanceof HTMLElement && active !== document.body ? active : null,
    sheet: openSheets.find((sheet) => sheet.panel.contains(active)),
  };
}

/**
 * What a sheet gives focus back to: what had it when the sheet opened. For a sheet opened from
 * another one that closed as it opened (⋯ → Skip), that's gone: then it's what that one would
 * have given focus back to. Asked once the sheet is on screen, when the other one has gone.
 */
const openerFor = ({ active, sheet }: Origin): HTMLElement | null =>
  sheet && !openSheets.includes(sheet) ? sheet.opener : active;

export interface SheetFrameProps {
  /** The id of the sheet's title. */
  labelledBy: string;
  /** The id of its description, if it has one. */
  describedBy?: string;
  /** `alertdialog`: a question that needs an answer (leave out `onClose`). */
  role?: 'dialog' | 'alertdialog';
  /**
   * Closes it: ×, Escape, a tap on the backdrop, or dragging it down (phones). Leave it out for a
   * sheet that needs an answer: then none of these close it.
   */
  onClose?: () => void;
  /** The top of the sheet, under the drag handle: on phones, dragging it moves the sheet. */
  header: ReactNode;
  /** The rest, which scrolls when it's long. */
  children: ReactNode;
}

/**
 * The frame every sheet shares (docs/08-mobile-app-experience.md §4.7): on phones a bottom sheet
 * that springs up, can be dragged down by its handle or header to close it (a quarter of its
 * height, or a flick), slides away when closed, and sits above the on-screen keyboard. From `sm`
 * up it's a centred dialog that fades and scales in. With reduced motion it only fades.
 *
 * Focus moves in, stays in (Tab cycles) and goes back where it was; Escape closes it. To animate
 * out, render it inside Motion's `<AnimatePresence>` with a key. While it leaves, it's inert and
 * hidden from screen readers.
 */
export function SheetFrame({
  labelledBy,
  describedBy,
  role = 'dialog',
  onClose,
  header,
  children,
}: SheetFrameProps) {
  useKeyboardInset();
  const isPresent = useIsPresent();
  const reduceMotion = useReducedMotion();
  const phone = !useMediaQuery(SM_UP);
  const draggable = phone && onClose !== undefined;
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  const [origin] = useState(() => originOf(document.activeElement));

  // The drag: the panel follows the finger down (and resists going up), and the backdrop fades
  // with it. `height` is measured when a drag starts.
  const controls = useDragControls();
  const dragY = useMotionValue(0);
  const [height, setHeight] = useState(1);
  const dim = useTransform(dragY, [0, height], [1, 0]);

  useEffect(() => {
    if (!isPresent) return;
    const node = panel.current;
    if (!node) return;
    const opener = openerFor(origin);
    const sheet: OpenSheet = { panel: node, opener };
    openSheets.push(sheet);

    const focusable = () => [...node.querySelectorAll<HTMLElement>(FOCUSABLE)];
    // A field that asked for focus (autoFocus) keeps it; otherwise the first thing in the body
    // (the first option, not Close).
    if (!node.contains(document.activeElement)) {
      const first = node.querySelector('[data-sheet-body]')?.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? focusable()[0] ?? node).focus({ preventScroll: true });
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (openSheets.at(-1) !== sheet) return;
      if (event.key === 'Escape') {
        if (!close.current) return;
        event.preventDefault();
        close.current();
      } else if (event.key === 'Tab') {
        const items = focusable();
        const [first, last] = [items[0], items.at(-1)];
        if (!first || !last) return;
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      openSheets.splice(openSheets.indexOf(sheet), 1);
      // Back where it was, unless the next sheet has already taken it (⋯ → the number pad).
      const active = document.activeElement;
      if (opener?.isConnected && (!active || active === document.body || node.contains(active))) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [isPresent, origin]);

  const startDrag = (event: PointerEvent<HTMLElement>) => {
    if (!draggable || (event.target as Element).closest('button, a, input, select, textarea')) {
      return;
    }
    controls.start(event);
  };

  const endDrag = (_event: unknown, info: PanInfo) => {
    const outcome = sheetDragOutcome({
      offset: info.offset.y,
      velocity: info.velocity.y,
      height: panel.current?.offsetHeight ?? 0,
    });
    if (outcome === 'dismiss') {
      // Leave it where the finger let go: the exit slides it the rest of the way.
      dragY.stop();
      haptic();
      close.current?.();
    }
  };

  const presence = reduceMotion
    ? {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0, transition: TRANSITION.exit },
        transition: TRANSITION.fast,
      }
    : phone
      ? {
          initial: { y: '100%' },
          animate: { y: 0 },
          exit: { y: '100%', transition: { ...SPRING.sheet, damping: 40 } },
          transition: SPRING.sheet,
        }
      : {
          initial: { opacity: 0, scale: 0.96 },
          animate: { opacity: 1, scale: 1 },
          exit: { opacity: 0, scale: 0.96, transition: TRANSITION.exit },
          transition: TRANSITION.enter,
        };

  return (
    <div
      inert={!isPresent}
      aria-hidden={isPresent ? undefined : true}
      // A question that needs an answer (a sync conflict) comes above any other sheet.
      className={`fixed inset-0 flex items-end justify-center pb-(--keyboard-inset,0px) sm:items-center sm:p-4 ${
        role === 'alertdialog' ? 'z-50' : 'z-40'
      }`}
    >
      <m.div
        aria-hidden="true"
        className="absolute inset-0"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: TRANSITION.base }}
        transition={TRANSITION.base}
        onClick={onClose}
      >
        <m.div className="size-full bg-ink/40" style={{ opacity: dim }} />
      </m.div>

      <m.div className="relative flex w-full max-w-md" {...presence}>
        <m.div
          ref={panel}
          role={role}
          aria-modal="true"
          aria-labelledby={labelledBy}
          aria-describedby={describedBy}
          tabIndex={-1}
          drag={draggable ? 'y' : false}
          dragListener={false}
          dragControls={controls}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 0.05, bottom: 1 }}
          dragTransition={{ bounceStiffness: SPRING.sheet.stiffness, bounceDamping: 35 }}
          onDragStart={() => setHeight(Math.max(panel.current?.offsetHeight ?? 1, 1))}
          onDragEnd={endDrag}
          style={{ y: dragY }}
          // The ::after paints the sheet below its bottom edge, so a spring that overshoots
          // (or a drag up) never shows a gap under it.
          className="relative flex max-h-[calc(85dvh-var(--keyboard-inset,0px))] w-full flex-col rounded-t-sheet border border-b-0 border-line bg-surface shadow-overlay outline-none after:absolute after:inset-x-0 after:top-full after:h-24 after:bg-surface sm:max-h-[85dvh] sm:rounded-sheet sm:border-b sm:after:hidden"
        >
          <div
            onPointerDown={startDrag}
            className={`shrink-0 select-none ${draggable ? 'cursor-grab touch-none active:cursor-grabbing' : ''}`}
          >
            {draggable && (
              <div aria-hidden="true" className="mx-auto mt-2 h-1.5 w-9 rounded-full bg-line" />
            )}
            {header}
          </div>
          <div
            data-sheet-body=""
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.25rem,calc(env(safe-area-inset-bottom)+0.5rem-var(--keyboard-inset,0px)))] md:px-6 md:pb-6"
          >
            {/* A sheet's buttons stay in the sheet, even over a full-screen flow. */}
            <FlowContext value={false}>{children}</FlowContext>
          </div>
        </m.div>
      </m.div>
    </div>
  );
}

interface SheetProps {
  title: string;
  description?: ReactNode;
  /** Leave out for a question that needs an answer (no ×; Escape and the backdrop do nothing). */
  onClose?: () => void;
  role?: 'dialog' | 'alertdialog';
  children: ReactNode;
}

/**
 * A modal panel with a title, an optional description and ×: a bottom sheet on phones (within
 * thumb reach, drag it down to close), a centred dialog from `sm` up. See SheetFrame.
 */
export function Sheet({ title, description, onClose, role, children }: SheetProps) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <SheetFrame
      labelledBy={titleId}
      describedBy={description ? descriptionId : undefined}
      role={role}
      onClose={onClose}
      header={
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-4 md:px-6 md:pt-6">
          <div className="min-w-0">
            <h2 id={titleId} className="text-title-3">
              {title}
            </h2>
            {description && (
              <div id={descriptionId} className="mt-1 text-sm text-ink-muted">
                {description}
              </div>
            )}
          </div>
          {onClose && (
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="press -mt-1 -mr-2 grid size-11 shrink-0 place-items-center rounded-full text-ink-muted hover:bg-surface-muted"
            >
              <CloseIcon className="size-5" />
            </button>
          )}
        </div>
      }
    >
      {children}
    </SheetFrame>
  );
}
