/**
 * A short, human name for a device from its browser's user agent, e.g. "Chrome on Android",
 * shown in Settings → Devices so the user can tell their sessions apart.
 *
 * Deliberately simple: it only needs to be recognisable, not exact. Unknown parts become
 * "Browser" / "unknown device". Returns undefined when there is no user agent at all.
 */
export function describeUserAgent(userAgent: string | null | undefined): string | undefined {
  const ua = userAgent?.trim();
  if (!ua) return undefined;
  return `${browserName(ua)} on ${platformName(ua)}`;
}

// Order matters: Edge, Opera and Samsung Internet also say "Chrome", and Chrome also says "Safari".
const BROWSERS: [RegExp, string][] = [
  [/\bEdg(e|A|iOS)?\//, 'Edge'],
  [/\b(OPR|Opera)\//, 'Opera'],
  [/\bSamsungBrowser\//, 'Samsung Internet'],
  [/\b(Firefox|FxiOS)\//, 'Firefox'],
  [/\b(Chrome|CriOS|HeadlessChrome|Chromium)\//, 'Chrome'],
  [/\bVersion\/[\d.]+.*\bSafari\//, 'Safari'],
];

const PLATFORMS: [RegExp, string][] = [
  [/\biPhone\b/, 'iPhone'],
  [/\biPad\b/, 'iPad'],
  [/\bAndroid\b/, 'Android'],
  [/\bCrOS\b/, 'ChromeOS'],
  [/\bWindows\b/, 'Windows'],
  [/\bMac OS X\b|\bMacintosh\b/, 'macOS'],
  [/\bLinux\b/, 'Linux'],
];

function browserName(ua: string): string {
  return BROWSERS.find(([pattern]) => pattern.test(ua))?.[1] ?? 'Browser';
}

function platformName(ua: string): string {
  return PLATFORMS.find(([pattern]) => pattern.test(ua))?.[1] ?? 'unknown device';
}
