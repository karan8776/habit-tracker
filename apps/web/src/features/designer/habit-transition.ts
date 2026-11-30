import type { CSSProperties } from 'react';
import { useViewTransitionState } from 'react-router';

/*
 * The shared-element transition between a habit's card and its page
 * (docs/08-mobile-app-experience.md §4.1, §4.5): the card on Today, Habits or an identity's page
 * grows into the hero at the top of the habit's page, and its emoji and name move into the hero's
 * icon and large title; back, they shrink into the card again. A `view-transition-name` must be
 * unique on the page, so each side carries it only during a transition to or from that habit's
 * page (React Router's useViewTransitionState).
 */
const names = (habitId: string) => ({
  card: `habit-card-${habitId}`,
  icon: `habit-icon-${habitId}`,
  title: `habit-${habitId}`,
});

export interface CardTransition {
  /** On the card itself. */
  card?: CSSProperties;
  /** On its emoji (or its colour dot). */
  icon?: CSSProperties;
  /** On its name. */
  title?: CSSProperties;
}

/** On a card: the styles for the card, its icon and its name. */
export function useCardTransition(habitId: string): CardTransition {
  const opening = useViewTransitionState(`/habits/${habitId}`);
  if (!opening) return {};
  const { card, icon, title } = names(habitId);
  return {
    card: { viewTransitionName: card },
    icon: { viewTransitionName: icon },
    title: { viewTransitionName: title },
  };
}

/** On the habit's page: the names for its hero, when the other screen shows the habit's card. */
export function usePageTransition(habitId: string | undefined): {
  card?: string;
  icon?: string;
  title?: string;
} {
  const page = useViewTransitionState(`/habits/${habitId ?? ''}`);
  const today = useViewTransitionState('/');
  const habits = useViewTransitionState('/habits');
  const identity = useViewTransitionState('/identities/:id');
  return habitId && page && (today || habits || identity) ? names(habitId) : {};
}
