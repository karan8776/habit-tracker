import {
  type PanInfo,
  type TargetAndTransition,
  useDragControls,
  useMotionValue,
  useMotionValueEvent,
  useReducedMotion,
} from 'motion/react';
import {
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  completeDistance,
  LONG_PRESS_MS,
  LONG_PRESS_TOLERANCE_PX,
  startsAtScreenEdge,
  swipeOutcome,
} from '../components/motion/gestures';
import { SPRING } from '../components/motion/transitions';
import { haptic } from './haptics';
import { safeLocalStorage } from './storage';

/** Which side of a swiped card shows: what swiping right does, or the actions on the left. */
export type SwipeSide = 'none' | 'complete' | 'actions';

interface SwipeActionOptions {
  /** The card and what's behind it: touching anything outside closes its open actions. */
  root: RefObject<HTMLElement | null>;
  /** How wide the actions revealed by swiping left are, in px. */
  trayWidth: number;
  /** Swiped right far enough (or flicked). */
  onComplete: () => void;
  /** Held without moving (touch only). */
  onLongPress?: () => void;
  /** Show the one-time hint on this card: it peeks each way, once on this device. */
  hint?: boolean;
}

/** Things inside a card that keep their own tap: a swipe or a long press never starts on them. */
const OWN_TAP = 'button, input, select, textarea';

/** ms. A browser sends the click that ends a touch right after the finger lifts. */
const CLICK_AFTER_RELEASE_MS = 350;

/**
 * A card you can swipe (docs/08-mobile-app-experience.md §4.2): right to complete (past
 * `completeDistance` its colour fills in behind it, with a tick), left to show its actions, which
 * stay open until one is used, the card is tapped or something else is touched. Holding it opens
 * `onLongPress`. Spread `card` on the `m.div` that moves; put the backgrounds behind it, inside
 * the `root` element.
 *
 * Touch only, and never from the screen's edge (the system back gesture): a mouse and a keyboard
 * use the card's buttons, which every gesture has. A tap after a swipe or a long press, or on a
 * card whose actions are open, doesn't reach the card's link.
 */
export function useSwipeAction({
  root,
  trayWidth,
  onComplete,
  onLongPress,
  hint = false,
}: SwipeActionOptions) {
  const reduceMotion = useReducedMotion();
  const x = useMotionValue(0);
  const drag = useDragControls();
  const [side, setSide] = useState<SwipeSide>('none');
  const [armed, setArmed] = useState(false);
  const [open, setOpen] = useState(false);
  const [peeking, setPeeking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [width, setWidth] = useState(0);
  /** Where the card rests: in its place, or moved left to show its actions. */
  const rest = open ? -trayWidth : 0;
  const isArmed = useRef(false);
  const isDragging = useRef(false);
  /** This touch is a swipe or a long press: the click that ends it (if any) isn't a tap. */
  const swallowing = useRef<AbortController | null>(null);
  const pressTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const callbacks = useRef({ onComplete, onLongPress });
  useEffect(() => {
    callbacks.current = { onComplete, onLongPress };
  });

  const close = useCallback(() => setOpen(false), []);

  useMotionValueEvent(x, 'change', (value) => {
    setSide(value > 0.5 ? 'complete' : value < -0.5 ? 'actions' : 'none');
    const nowArmed = width > 0 && value >= completeDistance(width);
    if (nowArmed !== isArmed.current) {
      isArmed.current = nowArmed;
      setArmed(nowArmed);
      if (nowArmed) haptic();
    }
  });

  // Touching anything else closes the actions.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, close, root]);

  useEffect(() => () => clearTimeout(pressTimer.current), []);

  // The one-time hint, a moment after the screen appears. Not with reduced motion (the buttons
  // are always there). It's remembered once the card really moved: Motion's engine loads after
  // the first paint, and a hint that didn't play should play next time.
  useEffect(() => {
    if (!hint || reduceMotion) return;
    const timers = [
      setTimeout(() => setPeeking(true), HINT_DELAY_MS),
      setTimeout(() => {
        if (x.get() !== 0) swipeHint.markSeen();
      }, HINT_DELAY_MS + 200),
      // Done (unless a finger took over the card: then letting go ends it).
      setTimeout(() => {
        if (!isDragging.current) setPeeking(false);
      }, HINT_DELAY_MS + PEEK_MS),
    ];
    return () => timers.forEach(clearTimeout);
  }, [hint, reduceMotion, x]);

  /**
   * Swallows the click that ends this touch, if the browser sends one, wherever it lands: after a
   * long press (whose cancelled menu Chrome turns into a click) the finger lifts over the sheet's
   * backdrop, which a click would close.
   */
  const swallowThisTouchsClick = (released = false) => {
    swallowing.current?.abort();
    const listening = new AbortController();
    swallowing.current = listening;
    const { signal } = listening;
    const swallow = (event: globalThis.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      listening.abort();
    };
    const release = () => setTimeout(() => listening.abort(), CLICK_AFTER_RELEASE_MS);
    window.addEventListener('click', swallow, { capture: true, signal });
    // Another touch has started: this one's click isn't coming any more (and that one's is real).
    window.addEventListener('pointerdown', () => listening.abort(), { capture: true, signal });
    if (released) {
      release();
    } else {
      window.addEventListener('pointerup', release, { once: true, signal });
      window.addEventListener('pointercancel', release, { once: true, signal });
    }
  };

  const cancelLongPress = () => {
    clearTimeout(pressTimer.current);
    pressTimer.current = undefined;
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    // Its actions open, a tap anywhere on the card (its buttons too) closes them, and does
    // nothing else. A drag goes on as usual: letting go decides.
    if (open) {
      const start = { x: event.clientX, y: event.clientY };
      const listening = new AbortController();
      window.addEventListener(
        'pointerup',
        (up) => {
          listening.abort();
          if (Math.hypot(up.clientX - start.x, up.clientY - start.y) > LONG_PRESS_TOLERANCE_PX) {
            return;
          }
          swallowThisTouchsClick(true);
          close();
        },
        { signal: listening.signal },
      );
      window.addEventListener('pointercancel', () => listening.abort(), {
        signal: listening.signal,
      });
    }
    if (event.pointerType === 'mouse') return;
    if ((event.target as Element).closest(OWN_TAP)) return;
    setWidth(event.currentTarget.offsetWidth);

    if (callbacks.current.onLongPress) {
      const start = { x: event.clientX, y: event.clientY };
      const listening = new AbortController();
      const stop = () => {
        cancelLongPress();
        listening.abort();
      };
      window.addEventListener(
        'pointermove',
        (move) => {
          const moved = Math.hypot(move.clientX - start.x, move.clientY - start.y);
          if (moved > LONG_PRESS_TOLERANCE_PX) stop();
        },
        { signal: listening.signal },
      );
      window.addEventListener('pointerup', stop, { signal: listening.signal });
      window.addEventListener('pointercancel', stop, { signal: listening.signal });
      cancelLongPress();
      pressTimer.current = setTimeout(() => {
        pressTimer.current = undefined;
        listening.abort();
        swallowThisTouchsClick();
        drag.cancel();
        haptic();
        callbacks.current.onLongPress?.();
      }, LONG_PRESS_MS);
    }

    if (!startsAtScreenEdge(event.clientX, window.innerWidth)) drag.start(event);
  };

  const onDragStart = () => {
    cancelLongPress();
    swallowThisTouchsClick();
    isDragging.current = true;
    setDragging(true);
    swipeHint.markSeen();
  };

  // Let go, the card springs back to where it rests (its drag constraints): in its place, or
  // with its actions open. A change of mind (opening or closing them) moves it there instead.
  const onDragEnd = (_event: unknown, info: PanInfo) => {
    isDragging.current = false;
    setDragging(false);
    setPeeking(false);
    const outcome = swipeOutcome({
      position: x.get(),
      velocity: info.velocity.x,
      width,
      trayWidth,
    });
    setOpen(outcome === 'reveal');
    if (outcome === 'complete') callbacks.current.onComplete();
  };

  // A click on a card whose actions are open (Enter on its link) closes them instead.
  const onClickCapture = (event: MouseEvent) => {
    if (!open) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  };

  return {
    /** Spread on the card's `m.div`. */
    card: {
      style: { x },
      initial: false,
      // Opening or closing the actions, and the hint, through Motion's animation feature (loaded
      // after the first paint), so the first screen carries no animation engine of its own.
      animate: peeking ? PEEK : { x: rest, transition: open ? SPRING.snappy : SPRING.settle },
      drag: 'x' as const,
      dragListener: false,
      dragControls: drag,
      dragDirectionLock: true,
      dragMomentum: false,
      // It follows the finger one to one, and on release springs back to where it rests.
      dragConstraints: { left: rest, right: rest },
      dragElastic: 1,
      dragTransition: {
        bounceStiffness: SPRING.settle.stiffness,
        bounceDamping: SPRING.settle.damping,
      },
      onPointerDown,
      onDragStart,
      onDragEnd,
      onClickCapture,
      onContextMenu: (event: MouseEvent) => {
        // A long press on a phone opens the card's actions, not the browser's link menu.
        if (
          event.nativeEvent instanceof globalThis.PointerEvent &&
          event.nativeEvent.pointerType === 'mouse'
        )
          return;
        const gesture = swallowing.current && !swallowing.current.signal.aborted;
        if (gesture || pressTimer.current !== undefined) event.preventDefault();
      },
    },
    side,
    /** Swiped right far enough: let go now and it completes. */
    armed,
    /** The actions on the left are open. */
    open,
    dragging,
    close,
  };
}

/** ms after the screen appears. */
const HINT_DELAY_MS = 900;
/** ms the hint takes. */
const PEEK_MS = 1400;

/** A little to the right (what a swipe right does), back, a little to the left, back. */
const PEEK: TargetAndTransition = {
  x: [0, 56, 0, -40, 0],
  transition: { duration: PEEK_MS / 1000, times: [0, 0.25, 0.5, 0.75, 1], ease: 'easeInOut' },
};

const HINT_KEY = 'habit-tracker:swipe-hint';

/**
 * Whether this device has seen that cards can be swiped (the first card peeks once, or the user
 * swiped one). Remembered on the device only.
 */
export const swipeHint = {
  pending: () => safeLocalStorage.get(HINT_KEY) === null,
  markSeen: () => safeLocalStorage.set(HINT_KEY, 'seen'),
};
