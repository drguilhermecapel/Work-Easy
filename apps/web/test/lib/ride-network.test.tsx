// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ open: vi.fn<() => Promise<boolean>>() }));
vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: {} }));
vi.mock('../../services/rideInterest', () => ({ rideNetworkOpen: server.open }));

import { forgetRideNetwork, useRideNetwork } from '../../lib/useRideNetwork';

beforeEach(() => {
  window.localStorage.clear();
  forgetRideNetwork();
  server.open.mockReset();
});
afterEach(cleanup);

const settled = async () => {
  const hook = renderHook(() => useRideNetwork());
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return hook.result.current;
};

describe('useRideNetwork', () => {
  it('is closed until the server says open, and asks once for every screen', async () => {
    server.open.mockResolvedValue(true);
    const first = renderHook(() => useRideNetwork());
    expect(first.result.current).toMatchObject({ open: false, loading: true, failed: false });
    await waitFor(() => expect(first.result.current).toMatchObject({ open: true, loading: false, failed: false }));
    expect(await settled()).toMatchObject({ open: true, loading: false, failed: false });
    expect(server.open).toHaveBeenCalledOnce();
  });

  it('starts from what this device last saw', async () => {
    server.open.mockResolvedValue(true);
    await settled();
    forgetRideNetwork();
    expect(renderHook(() => useRideNetwork()).result.current.open).toBe(true);
  });

  it('keeps the last answer on a failure and asks again on the next screen', async () => {
    server.open.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(false);
    expect(await settled()).toMatchObject({ open: false, loading: false, failed: true });
    expect(await settled()).toMatchObject({ open: false, loading: false, failed: false });
    expect(server.open).toHaveBeenCalledTimes(2);
  });

  it('asks again with "Tentar de novo"', async () => {
    server.open.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(true);
    const hook = renderHook(() => useRideNetwork());
    await waitFor(() => expect(hook.result.current.failed).toBe(true));
    act(() => hook.result.current.retry());
    expect(hook.result.current).toMatchObject({ loading: true, failed: false });
    await waitFor(() => expect(hook.result.current).toMatchObject({ open: true, loading: false }));
  });

  it('does not wait for ever for a server that never answers', async () => {
    vi.useFakeTimers();
    try {
      server.open.mockReturnValue(new Promise(() => {}));
      const hook = renderHook(() => useRideNetwork());
      await act(() => vi.advanceTimersByTimeAsync(8000));
      expect(hook.result.current).toMatchObject({ open: false, loading: false, failed: true });
    } finally {
      vi.useRealTimers();
    }
  });

  describe('on a page left open', () => {
    const minutes = (count: number) => act(() => vi.advanceTimersByTimeAsync(count * 60_000));
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

    it('every screen sees the change of the owner in 5 minutes at most, whatever the moment', async () => {
      for (let half = 0.25; half < 5; half += 0.5) {
        forgetRideNetwork();
        window.localStorage.clear();
        server.open.mockReset().mockResolvedValue(false);
        // The second screen opens on the answer of the first one
        const first = renderHook(() => useRideNetwork());
        await minutes(half);
        const second = renderHook(() => useRideNetwork());
        await minutes(half);
        expect([first, second].map(hook => hook.result.current.open)).toEqual([false, false]);
        server.open.mockResolvedValue(true);
        await minutes(5);
        expect([first, second].map(hook => hook.result.current.open)).toEqual([true, true]);
        // One question every 4 or 5 minutes, for all of them together
        expect(server.open.mock.calls.length).toBeLessThanOrEqual(1 + (2 * half + 5) / 4);
        cleanup();
      }
    });

    it('a reading that fails behind the screen changes nothing on it', async () => {
      server.open.mockResolvedValueOnce(false).mockRejectedValue(new Error('offline'));
      const hook = renderHook(() => useRideNetwork());
      await minutes(10);
      expect(server.open.mock.calls.length).toBeGreaterThan(1);
      expect(hook.result.current).toMatchObject({ open: false, loading: false, failed: false });
    });

    it('asks nothing while the page is hidden, and at once on the return', async () => {
      server.open.mockResolvedValueOnce(false).mockResolvedValue(true);
      const visible = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      const hook = renderHook(() => useRideNetwork());
      await minutes(20);
      expect(server.open).toHaveBeenCalledOnce();
      visible.mockReturnValue('visible');
      document.dispatchEvent(new Event('visibilitychange'));
      await minutes(0);
      expect(hook.result.current.open).toBe(true);
    });
  });

  it('closes again when the server says so', async () => {
    window.localStorage.setItem('we-corrida-aberta', '1');
    server.open.mockResolvedValue(false);
    expect((await settled()).open).toBe(false);
  });
});
