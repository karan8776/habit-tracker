import { m, type PanInfo, useDragControls, useIsPresent } from 'motion/react';
import { type PointerEvent, useRef, useState } from 'react';
import { useCountdown } from '../lib/useCountdown';
import { haptic } from '../lib/haptics';
import { CloseIcon } from './icons';
import { startsAtScreenEdge, toastSwipeOutcome } from './motion/gestures';
import { SPRING, TRANSITION } from './motion/transitions';
import type { ToastOptions } from './toast-context';

export interface Toast extends ToastOptions {
  id: string;
  /** How long it stays, in ms (not counting while paused). */
  duration: number;
}

/** Why a toast's timer is paused: a finger or the mouse on it, or keyboard focus in it. */
interface Hold {
  pointer: boolean;
  hover: boolean;
  focus: boolean;
}

/**
 * One toast: slides up with a spring, can be swiped away sideways (the × does the same), and
 * waits while touched, hovered or focused. With reduced motion it only fades.
 */
export function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: () => void }) {
  const isPresent = useIsPresent();
  const element = useRef<HTMLDivElement>(null);
  const controls = useDragControls();
  /** Where a swiped toast flies off to (px), or 0. */
  const [flyTo, setFlyTo] = useState(0);
  const [hold, setHold] = useState<Hold>({ pointer: false, hover: false, focus: false });
  const held = (reason: keyof Hold, value: boolean) =>
    setHold((current) => (current[reason] === value ? current : { ...current, [reason]: value }));
  useCountdown(toast.duration, hold.pointer || hold.hover || hold.focus || !isPresent, onDismiss);

  const press = (event: PointerEvent<HTMLDivElement>) => {
    held('pointer', true);
    // The finger may lift anywhere (it can drag the toast off itself).
    const listening = new AbortController();
    const release = () => {
      listening.abort();
      held('pointer', false);
    };
    window.addEventListener('pointerup', release, { signal: listening.signal });
    window.addEventListener('pointercancel', release, { signal: listening.signal });
    // Buttons keep their tap. Swipes never start at the side of the screen (the back gesture).
    if ((event.target as Element).closest('button')) return;
    if (startsAtScreenEdge(event.clientX, window.innerWidth)) return;
    controls.start(event);
  };

  const endSwipe = (_event: unknown, info: PanInfo) => {
    const width = element.current?.offsetWidth ?? 0;
    const direction = toastSwipeOutcome({
      offset: info.offset.x,
      velocity: info.velocity.x,
      width,
    });
    if (direction === 0) return; // it springs back
    haptic();
    setFlyTo(direction * (width + 48));
    onDismiss();
  };

  return (
    <m.div
      ref={element}
      role="status"
      layout
      inert={!isPresent}
      aria-hidden={isPresent ? undefined : true}
      drag="x"
      dragListener={false}
      dragControls={controls}
      dragSnapToOrigin
      onDragEnd={endSwipe}
      onPointerDown={press}
      onPointerEnter={(event) => event.pointerType === 'mouse' && held('hover', true)}
      onPointerLeave={(event) => event.pointerType === 'mouse' && held('hover', false)}
      onFocus={() => held('focus', true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) held('focus', false);
      }}
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={
        flyTo
          ? { opacity: 0, x: flyTo, transition: { ...SPRING.gentle, opacity: TRANSITION.base } }
          : { opacity: 0, scale: 0.96, transition: TRANSITION.exit }
      }
      transition={{ ...SPRING.snappy, opacity: TRANSITION.fast }}
      className={`pointer-events-auto flex w-full touch-pan-y items-center gap-3 rounded-card border px-4 py-3 text-sm shadow-overlay select-none ${
        toast.tone === 'celebrate'
          ? 'border-brand bg-brand-soft text-ink'
          : 'border-line bg-surface text-ink'
      }`}
    >
      <div className="min-w-0 flex-1">{toast.message}</div>
      {toast.action && (
        <button
          type="button"
          onClick={() => {
            toast.action?.onClick();
            onDismiss();
          }}
          className="press min-h-11 shrink-0 rounded-md px-3 font-semibold text-brand hover:bg-brand-soft"
        >
          {toast.action.label}
        </button>
      )}
      <button
        type="button"
        aria-label="Dismiss"
        onClick={onDismiss}
        className="press grid size-11 shrink-0 place-items-center rounded-md text-ink-muted hover:bg-surface-muted"
      >
        <CloseIcon className="size-4" />
      </button>
    </m.div>
  );
}
