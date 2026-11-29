/**
 * Unfinished forms kept on this device only (docs/modules/01-habit-designer.md §4 rule 7: the
 * wizard draft stays on the device; the saved habit syncs). Stored in localStorage as JSON.
 * Drafts can hold personal text, so logging out removes all of them.
 */
const PREFIX = 'habit-tracker:draft:';

function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export const drafts = {
  load(key: string): unknown {
    try {
      const raw = storage()?.getItem(PREFIX + key);
      return raw ? (JSON.parse(raw) as unknown) : undefined;
    } catch {
      return undefined;
    }
  },
  save(key: string, value: unknown): void {
    try {
      storage()?.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // Full or disabled storage: the wizard still works, the draft just isn't kept.
    }
  },
  remove(key: string): void {
    try {
      storage()?.removeItem(PREFIX + key);
    } catch {
      // Not critical.
    }
  },
  /** Every draft of every account on this device (log out, delete account). */
  clearAll(): void {
    const store = storage();
    if (!store) return;
    try {
      const keys = Array.from({ length: store.length }, (_, i) => store.key(i));
      for (const key of keys) if (key?.startsWith(PREFIX)) store.removeItem(key);
    } catch {
      // Not critical.
    }
  },
};
