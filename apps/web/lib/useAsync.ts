import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AppError, toAppError } from './errors';

export interface AsyncState<T> {
  data: T | undefined;
  error: AppError | null;
  loading: boolean;
  /** The reading on its way was asked by the clock, and not by the person or by a change. */
  byClock: boolean;
  /** Runs the loader again with the same key (e.g. after a change). `true`: only the clock asks (lib/usePolling.ts). */
  reload: (byClock?: unknown) => void;
}

interface Settled<T> {
  token: string;
  key: string;
  data?: T;
  error: AppError | null;
}

export interface AsyncOptions {
  keepDataOnError?: boolean;
}

/** How long the clock waits for an answer on its way. A read of the backend ends by itself before that (lib/supabase.ts). */
const PATIENCE_MS = 30_000;

/**
 * Minimal data loader for screens: runs `load` whenever `key` changes (or on
 * `reload`), ignores stale answers and converts failures to AppError.
 * `load` may change on every render; only `key` decides when to run.
 */
export function useAsync<T>(
  load: () => Promise<T>,
  key: string,
  { keepDataOnError = true }: AsyncOptions = {},
): AsyncState<T> {
  const loadRef = useRef(load);
  useLayoutEffect(() => {
    loadRef.current = load;
  });

  const [{ nonce, byClock }, setAsked] = useState({ nonce: 0, byClock: false });
  const [settled, setSettled] = useState<Settled<T>>({ token: '', key: '', error: null });
  const token = `${nonce}:${key}`;
  const askedAt = useRef(0);

  useEffect(() => {
    let active = true;
    const settle = (next: (previous: Settled<T>) => Settled<T>) => {
      if (!active) return;
      askedAt.current = 0;
      setSettled(next);
    };
    askedAt.current = Date.now();
    loadRef.current().then(
      data => settle(() => ({ token, key, data, error: null })),
      // Most screens keep data after a failed reload. Sensitive panels can discard it.
      (err: unknown) => settle(previous => ({
        token,
        key,
        data: keepDataOnError && previous.key === key ? previous.data : undefined,
        error: toAppError(err),
      })),
    );
    return () => {
      active = false;
    };
  }, [token, key, keepDataOnError]);

  const reload = useCallback((byClock?: unknown) => {
    // On a slow network a clock that threw away the answer on its way would never let one arrive
    if (byClock === true && Date.now() - askedAt.current < PATIENCE_MS) return;
    setAsked(previous => ({ nonce: previous.nonce + 1, byClock: byClock === true }));
  }, []);
  const sameKey = settled.key === key;

  return {
    data: sameKey ? settled.data : undefined,
    // What the clock asks leaves the last failure on the screen until the answer comes
    error: settled.token === token || (byClock && sameKey) ? settled.error : null,
    loading: settled.token !== token,
    byClock,
    reload,
  };
}
