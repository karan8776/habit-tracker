import { useEffect } from 'react';

export interface ViewportSize {
  /** The layout viewport's height (`window.innerHeight`). */
  innerHeight: number;
  /** The visual viewport: what's actually visible above the on-screen keyboard. */
  height: number;
  offsetTop: number;
  scale: number;
}

/**
 * How much of the bottom of the layout viewport the on-screen keyboard covers, in px.
 *
 * iPhone Safari (and Chrome on Android, by default) shrink only the *visual* viewport when the
 * keyboard opens, so a bar stuck to the bottom of the screen ends up behind the keyboard. The
 * difference between the two viewports is how far to lift it. Pinch-zoom also shrinks the visual
 * viewport: that's not a keyboard, so it counts as none.
 */
export function keyboardInset({ innerHeight, height, offsetTop, scale }: ViewportSize): number {
  if (scale > 1.01) return 0;
  const covered = innerHeight - height - offsetTop;
  return covered >= 1 ? Math.round(covered) : 0;
}

const PROPERTY = '--keyboard-inset';

/**
 * While mounted, keeps `--keyboard-inset` on `<html>` up to date (0px with no keyboard), so a
 * sticky action bar can sit right above the keyboard (`bottom: var(--keyboard-inset)`).
 * Browsers without the VisualViewport API leave it unset; the bar then uses 0.
 */
export function useKeyboardInset(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const inset = keyboardInset({
          innerHeight: window.innerHeight,
          height: viewport.height,
          offsetTop: viewport.offsetTop,
          scale: viewport.scale,
        });
        root.style.setProperty(PROPERTY, `${inset}px`);
      });
    };
    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      root.style.removeProperty(PROPERTY);
    };
  }, []);
}
