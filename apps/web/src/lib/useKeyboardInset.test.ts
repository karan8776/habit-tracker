import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keyboardInset, useKeyboardInset } from './useKeyboardInset';

describe('keyboardInset', () => {
  it('is how much of the screen the keyboard covers', () => {
    // iPhone 15 portrait, keyboard open: the visual viewport shrinks, the layout viewport doesn't.
    expect(keyboardInset({ innerHeight: 852, height: 516, offsetTop: 0, scale: 1 })).toBe(336);
    // Safari also scrolled the page to show the field.
    expect(keyboardInset({ innerHeight: 852, height: 516, offsetTop: 120, scale: 1 })).toBe(216);
  });

  it('is 0 with no keyboard, and ignores sub-pixel rounding', () => {
    expect(keyboardInset({ innerHeight: 852, height: 852, offsetTop: 0, scale: 1 })).toBe(0);
    expect(keyboardInset({ innerHeight: 852, height: 851.6, offsetTop: 0, scale: 1 })).toBe(0);
  });

  it('is 0 while zoomed in: that shrinks the visual viewport too, but it isn’t a keyboard', () => {
    expect(keyboardInset({ innerHeight: 852, height: 426, offsetTop: 200, scale: 2 })).toBe(0);
  });
});

class FakeViewport extends EventTarget {
  height = 852;
  offsetTop = 0;
  scale = 1;
}

describe('useKeyboardInset', () => {
  afterEach(() => {
    document.documentElement.style.removeProperty('--keyboard-inset');
  });

  it('keeps --keyboard-inset up to date while mounted, and removes it after', async () => {
    const viewport = new FakeViewport();
    vi.stubGlobal('visualViewport', viewport);
    vi.stubGlobal('innerHeight', 852);
    const inset = () => document.documentElement.style.getPropertyValue('--keyboard-inset');
    const nextFrame = () => act(() => new Promise((resolve) => requestAnimationFrame(resolve)));

    const { unmount } = renderHook(() => useKeyboardInset());
    await nextFrame();
    expect(inset()).toBe('0px');

    viewport.height = 516;
    viewport.dispatchEvent(new Event('resize'));
    await nextFrame();
    expect(inset()).toBe('336px');

    unmount();
    expect(inset()).toBe('');
  });

  it('stays while any user is mounted (a sheet over a flow)', async () => {
    vi.stubGlobal('visualViewport', new FakeViewport());
    vi.stubGlobal('innerHeight', 852);
    const inset = () => document.documentElement.style.getPropertyValue('--keyboard-inset');
    const flow = renderHook(() => useKeyboardInset());
    const sheet = renderHook(() => useKeyboardInset());
    await act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    expect(inset()).toBe('0px');

    sheet.unmount();
    expect(inset()).toBe('0px');
    flow.unmount();
    expect(inset()).toBe('');
  });

  it('does nothing without the VisualViewport API', () => {
    vi.stubGlobal('visualViewport', undefined);
    renderHook(() => useKeyboardInset());
    expect(document.documentElement.style.getPropertyValue('--keyboard-inset')).toBe('');
  });
});
