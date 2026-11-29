import { afterEach, describe, expect, it, vi } from 'vitest';
import { haptic } from './haptics';

const prefersReducedMotion = (reduce: boolean) =>
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({ matches: reduce && query.includes('reduce'), media: query })),
  );

describe('haptic', () => {
  afterEach(() => {
    // jsdom has no navigator.vibrate: remove the one a test added.
    Reflect.deleteProperty(navigator, 'vibrate');
  });

  it('vibrates where the browser supports it', () => {
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    prefersReducedMotion(false);

    haptic();
    haptic('success');

    expect(vibrate).toHaveBeenNthCalledWith(1, 10);
    expect(vibrate).toHaveBeenNthCalledWith(2, [12, 60, 18]);
  });

  it('does nothing without a vibration API (iPhone Safari)', () => {
    prefersReducedMotion(false);
    expect(() => haptic()).not.toThrow();
  });

  it('stays still when the device asks for reduced motion', () => {
    const vibrate = vi.fn(() => true);
    Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
    prefersReducedMotion(true);

    haptic();

    expect(vibrate).not.toHaveBeenCalled();
  });

  it('ignores a browser that refuses to vibrate', () => {
    Object.defineProperty(navigator, 'vibrate', {
      value: () => {
        throw new DOMException('Blocked', 'NotAllowedError');
      },
      configurable: true,
    });
    prefersReducedMotion(false);

    expect(() => haptic()).not.toThrow();
  });
});
