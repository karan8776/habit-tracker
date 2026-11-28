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
}
