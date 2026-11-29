/**
 * Shown while the first screen's chunk loads on a cold start (usually a few milliseconds): the
 * app's background, so nothing flashes.
 */
export function BootScreen() {
  return <div aria-busy="true" className="min-h-dvh bg-canvas" />;
}
