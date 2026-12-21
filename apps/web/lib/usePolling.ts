import { useEffect, useLayoutEffect, useRef } from 'react';

// Plan SC-06: reread a screen on its own while it is visible. Every 10 s, every 30 s after the first 5 minutes,
// and nothing while the tab is hidden; coming back to the tab rereads at once. The live inbox of FD-07 replaces
// this when it exists: the screen keeps the same callback.

export interface PollingOptions {
  enabled?: boolean;
  intervalMs?: number;
  /** After this long on the screen, the slower interval applies. */
  slowAfterMs?: number;
  slowIntervalMs?: number;
}

const visible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden';

export function usePolling(
  callback: () => void,
  { enabled = true, intervalMs = 10_000, slowAfterMs = 5 * 60_000, slowIntervalMs = 30_000 }: PollingOptions = {},
): void {
  const callbackRef = useRef(callback);
  useLayoutEffect(() => {
    callbackRef.current = callback;
  });

  useEffect(() => {
    if (!enabled) return;
    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (!visible()) return;
      const delay = Date.now() - startedAt >= slowAfterMs ? slowIntervalMs : intervalMs;
      timer = setTimeout(() => {
        timer = null;
        if (!visible()) return;
        callbackRef.current();
        schedule();
      }, delay);
    };

    const onVisibility = () => {
      if (visible()) {
        callbackRef.current();
        schedule();
      } else if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    schedule();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, intervalMs, slowAfterMs, slowIntervalMs]);
}
