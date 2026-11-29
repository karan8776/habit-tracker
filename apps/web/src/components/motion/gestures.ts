/*
 * When a drag or a swipe counts (docs/08-mobile-app-experience.md §4.7, §4.9). Pure, so the
 * thresholds are unit tested; the components only pass in what Motion measured on release.
 */

/** px/s. A flick at least this fast decides on its own, whatever the distance. */
export const FLICK_VELOCITY = 500;

/** A sheet closes once dragged down past this share of its height. */
export const SHEET_DISMISS_DISTANCE = 0.25;

/** A toast goes once swiped sideways past this share of its width. */
export const TOAST_DISMISS_DISTANCE = 0.35;

/**
 * px. Horizontal swipes never start this close to the side of the screen: iPhone's back swipe
 * (and Android's back gesture) start there (§2).
 */
export const SCREEN_EDGE_PX = 24;

interface Release {
  /** How far it was dragged, in px (down or right is positive). */
  offset: number;
  /** How fast it was moving when let go, in px/s (same sign as offset). */
  velocity: number;
}

/**
 * Letting go of a sheet dragged by its handle: a flick down closes it, a flick up keeps it, and
 * otherwise it closes once it was dragged a quarter of its height.
 */
export function sheetDragOutcome({
  offset,
  velocity,
  height,
}: Release & { height: number }): 'dismiss' | 'stay' {
  if (offset <= 0 || velocity <= -FLICK_VELOCITY) return 'stay';
  if (velocity >= FLICK_VELOCITY) return 'dismiss';
  return offset >= height * SHEET_DISMISS_DISTANCE ? 'dismiss' : 'stay';
}

/**
 * Letting go of a toast swiped sideways: which way it leaves (1 right, -1 left), or 0 to stay.
 * A flick in the swipe's direction is enough; a flick back keeps it, however far it went.
 */
export function toastSwipeOutcome({
  offset,
  velocity,
  width,
}: Release & { width: number }): -1 | 0 | 1 {
  const direction = Math.sign(offset) as -1 | 0 | 1;
  if (direction === 0) return 0;
  const along = velocity * direction; // > 0: still moving the way it was swiped
  if (along <= -FLICK_VELOCITY) return 0;
  if (along >= FLICK_VELOCITY) return direction;
  return Math.abs(offset) >= width * TOAST_DISMISS_DISTANCE ? direction : 0;
}

/** True for a touch that starts in the strip at either side of the screen (`SCREEN_EDGE_PX`). */
export function startsAtScreenEdge(clientX: number, screenWidth: number): boolean {
  return clientX < SCREEN_EDGE_PX || clientX > screenWidth - SCREEN_EDGE_PX;
}
