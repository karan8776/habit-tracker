import { describe, expect, it } from 'vitest';
import { sheetDragOutcome, startsAtScreenEdge, toastSwipeOutcome } from './gestures';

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
