/**
 * localStorage that never throws (private mode, storage disabled, quota). Only for small,
 * non-critical values: the remembered account and the theme.
 */
export const safeLocalStorage = {
  get(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      // Not critical: the app works without it.
    }
  },
  remove(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      // Not critical.
    }
  },
};
