import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCountdown } from './useCountdown';

describe('useCountdown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('calls back once the time is up', () => {
    const done = vi.fn();
    renderHook(() => useCountdown(6_000, false, done));
    vi.advanceTimersByTime(5_999);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledOnce();
  });

  it('stops while paused, and keeps the time that was left', () => {
    const done = vi.fn();
    const { rerender } = renderHook(({ paused }) => useCountdown(6_000, paused, done), {
      initialProps: { paused: false },
    });
    vi.advanceTimersByTime(4_000);
    rerender({ paused: true }); // e.g. a finger on the toast
    vi.advanceTimersByTime(30_000);
    expect(done).not.toHaveBeenCalled();

    rerender({ paused: false });
    vi.advanceTimersByTime(1_999);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledOnce();
  });
});
