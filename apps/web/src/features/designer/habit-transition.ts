import type { CSSProperties } from 'react';
import { useViewTransitionState } from 'react-router';

/*
 * The shared-element transition between a habit's card and its page
 * (docs/08-mobile-app-experience.md §4.1): the habit's name moves from the card on Today, Habits
 * or an identity's page into the large title of its own page, and back. A
 * `view-transition-name` must be unique on the page, so each side carries it only during a
 * transition to or from that habit's page (React Router's useViewTransitionState).
 */
const nameFor = (habitId: string) => `habit-${habitId}`;

/** On a card: the style for the habit's name. */
export function useCardTitleTransition(habitId: string): CSSProperties | undefined {
  const opening = useViewTransitionState(`/habits/${habitId}`);
  return opening ? { viewTransitionName: nameFor(habitId) } : undefined;
}

/** On the habit's page: the name for its title, when the other screen shows the habit's card. */
export function usePageTitleTransition(habitId: string | undefined): string | undefined {
  const page = useViewTransitionState(`/habits/${habitId ?? ''}`);
  const today = useViewTransitionState('/');
  const habits = useViewTransitionState('/habits');
  const identity = useViewTransitionState('/identities/:id');
  return habitId && page && (today || habits || identity) ? nameFor(habitId) : undefined;
}
