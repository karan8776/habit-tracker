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

/* ---------- Habit cards on Today (§4.2): swipe right to complete, left for more ---------- */

/** A card swiped right past this share of its width completes the habit (its colour fills in). */
export const SWIPE_COMPLETE_DISTANCE = 0.4;

/** ms. Holding a card this long without moving opens its actions (like ⋯). */
export const LONG_PRESS_MS = 500;

/** px. A finger that moves further than this isn't a long press (it's a swipe or a scroll). */
export const LONG_PRESS_TOLERANCE_PX = 10;

/** Where a card swiped right is far enough to complete when let go. */
export const completeDistance = (width: number) => width * SWIPE_COMPLETE_DISTANCE;

/**
 * Letting go of a swiped habit card (`position`: where the card is, in px from its place; right
 * is positive). Right: past `completeDistance` it completes (a flick back keeps it); a flick right
 * from halfway does too. Left: half the actions shown, or a flick left, opens them (it also
 * decides for a card whose actions are already open). Anything else goes back.
 */
export function swipeOutcome({
  position,
  velocity,
  width,
  trayWidth,
}: {
  position: number;
  /** px/s, right is positive. */
  velocity: number;
  width: number;
  /** How wide the actions revealed by swiping left are. */
  trayWidth: number;
}): 'complete' | 'reveal' | 'close' {
  if (position > 0) {
    const goal = completeDistance(width);
    if (velocity <= -FLICK_VELOCITY) return 'close';
    if (position >= goal) return 'complete';
    return velocity >= FLICK_VELOCITY && position >= goal / 2 ? 'complete' : 'close';
  }
  if (position < 0) {
    if (velocity >= FLICK_VELOCITY) return 'close';
    if (velocity <= -FLICK_VELOCITY) return 'reveal';
    return position <= -trayWidth / 2 ? 'reveal' : 'close';
  }
  return 'close';
}

/* ---------- Pull to refresh (§2): on Today, at the top of the page ---------- */

/** px. How far the indicator travels at most, however far the finger goes. */
export const PULL_MAX_PX = 140;

/** px. Let go past this (the indicator's travel, not the finger's) and it refreshes. */
export const PULL_REFRESH_PX = 64;

/** px. Where the indicator waits while refreshing. */
export const PULL_REST_PX = 56;

/**
 * How far the indicator follows a finger pulled down `pulled` px: one to one at first, then
 * harder and harder (a rubber band), never past `PULL_MAX_PX`.
 */
export function pullDistance(pulled: number): number {
  if (!(pulled > 0)) return 0;
  return PULL_MAX_PX * (1 - Math.exp(-pulled / PULL_MAX_PX));
}

/** Letting go of a pull: far enough refreshes, otherwise it goes back. */
export function pullOutcome(distance: number): 'refresh' | 'cancel' {
  return distance >= PULL_REFRESH_PX ? 'refresh' : 'cancel';
}

/* ---------- A flow's preview peek (§4.6): drag it up to open, down to close ---------- */

/** A peek opens (or closes) once dragged this share of the way between its two positions. */
export const PEEK_TOGGLE_DISTANCE = 0.25;

/**
 * Letting go of a peek dragged by its handle (`offset`: how far it moved, down is positive;
 * `travel`: the distance between closed and open). A flick decides on its own, up opens and down
 * closes; otherwise it changes once dragged a quarter of the way, and goes back if not.
 */
export function peekDragOutcome({
  offset,
  velocity,
  travel,
  open,
}: Release & { travel: number; open: boolean }): 'open' | 'closed' {
  if (velocity <= -FLICK_VELOCITY) return 'open';
  if (velocity >= FLICK_VELOCITY) return 'closed';
  const moved = travel * PEEK_TOGGLE_DISTANCE;
  if (open) return offset >= moved ? 'closed' : 'open';
  return -offset >= moved ? 'open' : 'closed';
}

/* ---------- Steps in a flow (§4.6): which way the next one slides in ---------- */

/** 1: the new step comes from the right (forward); -1: from the left (back); 0: no move. */
export function stepDirection(from: number, to: number): -1 | 0 | 1 {
  return to > from ? 1 : to < from ? -1 : 0;
}
