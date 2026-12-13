import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useOnlineStatus } from '../../src/hooks/useOnlineStatus';

function setNavigatorOnline(value: boolean) {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
}

// AC2: the app knows when it is running without a network.
describe('useOnlineStatus (AC2)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reports the initial online state', () => {
    setNavigatorOnline(true);
    expect(renderHook(() => useOnlineStatus()).result.current).toBe(true);
  });

  it('reports offline at start-up in airplane mode', () => {
    setNavigatorOnline(false);
    expect(renderHook(() => useOnlineStatus()).result.current).toBe(false);
  });

  it('updates on offline and online events', () => {
    setNavigatorOnline(true);
    const { result } = renderHook(() => useOnlineStatus());

    act(() => {
      setNavigatorOnline(false);
      window.dispatchEvent(new Event('offline'));
    });
    expect(result.current).toBe(false);

    act(() => {
      setNavigatorOnline(true);
      window.dispatchEvent(new Event('online'));
    });
    expect(result.current).toBe(true);
  });

  it('stops listening after unmount', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useOnlineStatus());
    unmount();
    expect(remove).toHaveBeenCalledWith('online', expect.any(Function));
    expect(remove).toHaveBeenCalledWith('offline', expect.any(Function));
  });
});
