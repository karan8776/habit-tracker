import { describe, expect, it, vi } from 'vitest';
import { keepDataOnDevice } from './persistent-storage';

const storage = (persisted: boolean, granted: boolean) => ({
  persisted: vi.fn().mockResolvedValue(persisted),
  persist: vi.fn().mockResolvedValue(granted),
});

describe('keepDataOnDevice', () => {
  it('asks the browser to keep the data, and says whether it will', async () => {
    const granted = storage(false, true);
    expect(await keepDataOnDevice(granted)).toBe(true);
    expect(granted.persist).toHaveBeenCalledOnce();

    const refused = storage(false, false);
    expect(await keepDataOnDevice(refused)).toBe(false);
  });

  it('doesn’t ask again once the data is kept', async () => {
    const kept = storage(true, true);
    expect(await keepDataOnDevice(kept)).toBe(true);
    expect(kept.persist).not.toHaveBeenCalled();
  });

  it('does nothing where the browser can’t keep data, and never throws', async () => {
    expect(await keepDataOnDevice(undefined)).toBe(false);
    expect(await keepDataOnDevice({})).toBe(false);
    const failing = {
      persisted: vi.fn().mockResolvedValue(false),
      persist: vi.fn().mockRejectedValue(new Error('denied')),
    };
    expect(await keepDataOnDevice(failing)).toBe(false);
  });
});
