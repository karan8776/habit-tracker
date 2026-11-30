import type { Habit } from '@habit/shared';
import { type TargetAndTransition, useDragControls } from 'motion/react';
import { Reorder } from 'motion/react-m';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { SPRING } from '../../components/motion/transitions';
import { haptic } from '../../lib/haptics';
import { useLongPress } from '../../lib/useLongPress';
import { sameOrder } from './habit-list';

interface HabitGroupListProps {
  /** In display order. */
  habits: readonly Habit[];
  /** Whether its habits can be dragged into another order (active habits, more than one). */
  reorderable: boolean;
  /** Dropped in a new order: the ids of `habits`, in it. */
  onReorder: (ids: string[]) => void;
  /** Held without moving it (touch): the card's actions, like ⋯. Leave out for none. */
  onHold?: (habit: Habit) => void;
  /** A habit's card. `lifted`: it's held up to be moved. */
  renderCard: (habit: Habit, lifted: boolean) => ReactNode;
}

/**
 * One identity's habits in the Habits list. When they can be reordered (docs/08 §4.4): hold a card
 * and drag it (Motion's `Reorder`, from `motion/react-m` so it takes its features from the app's
 * `LazyMotion`): it lifts with a shadow and a tick, the others make room, and dropping it saves
 * the new order once. Holding a card and letting go without moving it opens its actions, where
 * Move up and Move down do the same for a keyboard or a screen reader.
 *
 * Touch only, like every gesture here: the page doesn't scroll under a lifted card (its
 * `touchmove` is cancelled, which also tells pull to refresh to stay out of it), and Motion
 * scrolls the page when the card reaches the top or bottom of the screen.
 */
export function HabitGroupList({
  habits,
  reorderable,
  onReorder,
  onHold,
  renderCard,
}: HabitGroupListProps) {
  if (!reorderable) {
    return (
      <ul className="space-y-3">
        {habits.map((habit) => (
          <HoldableItem key={habit.id} habit={habit} onHold={onHold}>
            {renderCard(habit, false)}
          </HoldableItem>
        ))}
      </ul>
    );
  }
  return (
    <ReorderableList
      habits={habits}
      onReorder={onReorder}
      onHold={onHold}
      renderCard={renderCard}
    />
  );
}

/** A card that isn't moved: holding it opens its actions, like ⋯. */
function HoldableItem({
  habit,
  onHold,
  children,
}: {
  habit: Habit;
  onHold?: (habit: Habit) => void;
  children: ReactNode;
}) {
  const press = useLongPress(onHold && (() => onHold(habit)));
  return (
    <li onPointerDown={press.onPointerDown} onContextMenu={press.onContextMenu}>
      {children}
    </li>
  );
}

function ReorderableList({
  habits,
  onReorder,
  onHold,
  renderCard,
}: Omit<HabitGroupListProps, 'reorderable'>) {
  /** The order while a card is being dragged (saved when it's dropped). */
  const [order, setOrder] = useState<string[] | null>(null);
  const dragged = useRef<string[] | null>(null);
  const lifted = useRef(false);
  const list = useRef<HTMLUListElement>(null);

  const byId = new Map(habits.map((habit) => [habit.id, habit]));
  const saved = habits.map((habit) => habit.id);
  // Habits that came or went during a drag (a refetch) keep the list whole.
  const ids = order
    ? [...order.filter((id) => byId.has(id)), ...saved.filter((id) => !order.includes(id))]
    : saved;

  // While a card is held, the finger moves it, not the page (nor pull to refresh). Registered
  // for the list's whole life, not on lift: a touch's listeners are fixed when it starts.
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const onTouchMove = (event: TouchEvent) => {
      if (lifted.current && event.cancelable) event.preventDefault();
    };
    element.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => element.removeEventListener('touchmove', onTouchMove);
  }, []);

  const lift = () => {
    lifted.current = true;
  };
  const drop = () => {
    lifted.current = false;
    const next = dragged.current;
    dragged.current = null;
    // The cache takes the new order in the same render (the outbox's optimistic update).
    if (next && !sameOrder(next, saved)) onReorder(next);
    setOrder(null);
  };

  return (
    <Reorder.Group
      ref={list}
      as="ul"
      axis="y"
      values={ids}
      onReorder={(next: string[]) => {
        dragged.current = next;
        setOrder(next);
        haptic();
      }}
      className="space-y-3"
    >
      {ids.map((id) => {
        const habit = byId.get(id)!;
        return (
          <ReorderableItem
            key={id}
            id={id}
            onLift={lift}
            onDrop={drop}
            onHold={onHold && (() => onHold(habit))}
          >
            {(isLifted) => renderCard(habit, isLifted)}
          </ReorderableItem>
        );
      })}
    </Reorder.Group>
  );
}

const LIFTED: TargetAndTransition = { scale: 1.03, transition: SPRING.snappy };
const RESTING: TargetAndTransition = { scale: 1, transition: SPRING.settle };

function ReorderableItem({
  id,
  onLift,
  onDrop,
  onHold,
  children,
}: {
  id: string;
  onLift: () => void;
  onDrop: () => void;
  onHold?: () => void;
  children: (lifted: boolean) => ReactNode;
}) {
  const controls = useDragControls();
  const [lifted, setLifted] = useState(false);
  /** The held card moved far enough to be a drag (Motion started it). */
  const moved = useRef(false);

  const press = useLongPress((event) => {
    moved.current = false;
    setLifted(true);
    onLift();
    controls.start(event);
    // Let go without moving it: it settles back, and its actions open (unless the browser took
    // the touch over).
    const listening = new AbortController();
    const release = (event: PointerEvent) => {
      listening.abort();
      if (moved.current) return; // a drag: Motion ends it (onDragEnd)
      setLifted(false);
      onDrop();
      if (event.type === 'pointerup') onHold?.();
    };
    window.addEventListener('pointerup', release, { signal: listening.signal });
    window.addEventListener('pointercancel', release, { signal: listening.signal });
  });

  return (
    <Reorder.Item
      value={id}
      as="li"
      // Held, not grabbed at once: a finger on a card scrolls the list as usual.
      dragListener={false}
      dragControls={controls}
      // Moving with the keyboard is in the card's actions (Move up / Move down), so the item
      // itself isn't a tab stop.
      tabIndex={undefined}
      onPointerDown={press.onPointerDown}
      onContextMenu={press.onContextMenu}
      onDragStart={() => {
        moved.current = true;
      }}
      onDragEnd={() => {
        setLifted(false);
        onDrop();
      }}
      initial={false}
      animate={lifted ? LIFTED : RESTING}
      // Held up (the e2e gestures wait for it rather than for a fixed time).
      data-lifted={lifted || undefined}
      className="relative"
    >
      {children(lifted)}
    </Reorder.Item>
  );
}
