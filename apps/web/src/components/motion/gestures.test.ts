import { describe, expect, it } from 'vitest';
import {
  peekDragOutcome,
  PULL_MAX_PX,
  PULL_REFRESH_PX,
  pullDistance,
  pullOutcome,
  sheetDragOutcome,
  startsAtScreenEdge,
  stepDirection,
  swipeOutcome,
  toastSwipeOutcome,
} from './gestures';

describe('sheetDragOutcome', () => {
  const height = 400;

  it('closes once dragged down a quarter of the sheet', () => {
    expect(sheetDragOutcome({ offset: 99, velocity: 0, height })).toBe('stay');
    expect(sheetDragOutcome({ offset: 100, velocity: 0, height })).toBe('dismiss');
    expect(sheetDragOutcome({ offset: 300, velocity: 120, height })).toBe('dismiss');
  });

  it('closes on a flick down, however short', () => {
    expect(sheetDragOutcome({ offset: 20, velocity: 499, height })).toBe('stay');
    expect(sheetDragOutcome({ offset: 20, velocity: 500, height })).toBe('dismiss');
  });

  it('stays when flicked back up, or dragged up', () => {
    expect(sheetDragOutcome({ offset: 250, velocity: -500, height })).toBe('stay');
    expect(sheetDragOutcome({ offset: -30, velocity: 900, height })).toBe('stay');
    expect(sheetDragOutcome({ offset: 0, velocity: 0, height })).toBe('stay');
  });
});

describe('toastSwipeOutcome', () => {
  const width = 360;

  it('leaves the way it was swiped, once past a third of its width', () => {
    expect(toastSwipeOutcome({ offset: 125, velocity: 0, width })).toBe(0);
    expect(toastSwipeOutcome({ offset: 126, velocity: 0, width })).toBe(1);
    expect(toastSwipeOutcome({ offset: -126, velocity: 0, width })).toBe(-1);
  });

  it('leaves on a flick in the swipe’s direction', () => {
    expect(toastSwipeOutcome({ offset: 30, velocity: 600, width })).toBe(1);
    expect(toastSwipeOutcome({ offset: -30, velocity: -600, width })).toBe(-1);
  });

  it('stays when flicked back, or barely moved', () => {
    expect(toastSwipeOutcome({ offset: 200, velocity: -600, width })).toBe(0);
    expect(toastSwipeOutcome({ offset: -200, velocity: 600, width })).toBe(0);
    expect(toastSwipeOutcome({ offset: 0, velocity: 900, width })).toBe(0);
  });
});

describe('startsAtScreenEdge', () => {
  it('is the 24 px strip at either side, where the system back swipe starts', () => {
    expect(startsAtScreenEdge(23, 393)).toBe(true);
    expect(startsAtScreenEdge(24, 393)).toBe(false);
    expect(startsAtScreenEdge(369, 393)).toBe(false);
    expect(startsAtScreenEdge(370, 393)).toBe(true);
  });
});

describe('swipeOutcome (a habit card on Today)', () => {
  const card = { width: 360, trayWidth: 216 };
  const release = (position: number, velocity = 0) => swipeOutcome({ ...card, position, velocity });

  it('completes once swiped right past 40% of the card', () => {
    expect(release(143)).toBe('close');
    expect(release(144)).toBe('complete');
    expect(release(300, 200)).toBe('complete');
  });

  it('completes on a flick right from halfway there, not from a nudge', () => {
    expect(release(72, 500)).toBe('complete');
    expect(release(71, 900)).toBe('close');
    expect(release(72, 499)).toBe('close');
  });

  it('a flick back to the left cancels, however far it went', () => {
    expect(release(300, -500)).toBe('close');
  });

  it('opens the actions once half of them show, or on a flick left', () => {
    expect(release(-107)).toBe('close');
    expect(release(-108)).toBe('reveal');
    expect(release(-20, -500)).toBe('reveal');
  });

  it('closes open actions dragged or flicked back', () => {
    // Open, the card sits at -216: dragged back past half of the actions, it closes.
    expect(release(-216)).toBe('reveal');
    expect(release(-100)).toBe('close');
    expect(release(-200, 500)).toBe('close');
    expect(release(0)).toBe('close');
  });
});

describe('pull to refresh', () => {
  it('follows the finger at first, then resists, never past the maximum', () => {
    expect(pullDistance(0)).toBe(0);
    expect(pullDistance(-40)).toBe(0);
    expect(pullDistance(10)).toBeCloseTo(9.65, 1);
    expect(pullDistance(100)).toBeLessThan(100);
    expect(pullDistance(400)).toBeLessThan(PULL_MAX_PX);
    expect(pullDistance(10_000)).toBeCloseTo(PULL_MAX_PX, 5);
  });

  it('refreshes when let go far enough down', () => {
    expect(pullOutcome(PULL_REFRESH_PX - 1)).toBe('cancel');
    expect(pullOutcome(PULL_REFRESH_PX)).toBe('refresh');
    // About 90 px of finger travel gets there.
    expect(pullOutcome(pullDistance(85))).toBe('cancel');
    expect(pullOutcome(pullDistance(90))).toBe('refresh');
  });
});

describe('peekDragOutcome', () => {
  const travel = 400;

  it('opens once dragged up a quarter of the way, and goes back below that', () => {
    expect(peekDragOutcome({ offset: -99, velocity: 0, travel, open: false })).toBe('closed');
    expect(peekDragOutcome({ offset: -100, velocity: 0, travel, open: false })).toBe('open');
    // Dragging a closed peek down does nothing.
    expect(peekDragOutcome({ offset: 200, velocity: 0, travel, open: false })).toBe('closed');
  });

  it('closes once dragged down a quarter of the way', () => {
    expect(peekDragOutcome({ offset: 99, velocity: 0, travel, open: true })).toBe('open');
    expect(peekDragOutcome({ offset: 100, velocity: 0, travel, open: true })).toBe('closed');
    expect(peekDragOutcome({ offset: -50, velocity: 0, travel, open: true })).toBe('open');
  });

  it('a flick decides on its own: up opens, down closes', () => {
    expect(peekDragOutcome({ offset: -10, velocity: -600, travel, open: false })).toBe('open');
    expect(peekDragOutcome({ offset: 10, velocity: 600, travel, open: true })).toBe('closed');
    // A flick back the other way wins over the distance.
    expect(peekDragOutcome({ offset: -300, velocity: 600, travel, open: false })).toBe('closed');
    expect(peekDragOutcome({ offset: 300, velocity: -600, travel, open: true })).toBe('open');
  });
});

describe('stepDirection', () => {
  it('forward comes from the right, back from the left', () => {
    expect(stepDirection(2, 3)).toBe(1);
    expect(stepDirection(2, 8)).toBe(1);
    expect(stepDirection(3, 0)).toBe(-1);
    expect(stepDirection(4, 4)).toBe(0);
  });
});
