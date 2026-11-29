import type { Theme } from '@habit/shared';
import { safeLocalStorage } from '../lib/storage';

/** Also read by the inline script in index.html, so the theme applies before the first paint. */
export const THEME_STORAGE_KEY = 'habit-tracker:theme';

/**
 * Applies the synced theme preference. `system` follows the device (prefers-color-scheme);
 * `light` / `dark` override it through `<html data-theme>` (see styles/index.css).
 */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === 'system') {
    delete root.dataset['theme'];
    safeLocalStorage.remove(THEME_STORAGE_KEY);
  } else {
    root.dataset['theme'] = theme;
    safeLocalStorage.set(THEME_STORAGE_KEY, theme);
  }
  syncThemeColor(theme);
}

/**
 * The browser's status bar / title bar colour (`<meta name="theme-color">`) follows the app's
 * theme, not only the device's: index.html has one tag per colour scheme, with the app's
 * background colour; a forced theme gives both tags its colour. The inline script in index.html
 * does the same before the first paint.
 */
function syncThemeColor(theme: Theme): void {
  const tags = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
  for (const tag of tags) tag.dataset['scheme'] ??= tag.content;
  const forced =
    theme === 'system'
      ? undefined
      : tags.find((tag) => tag.getAttribute('media')?.includes(theme))?.dataset['scheme'];
  for (const tag of tags) tag.content = forced ?? tag.dataset['scheme']!;
}
