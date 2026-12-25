import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useLocation, useNavigate, type NavigateOptions, type To } from 'react-router-dom';

// On a slow network the address changes before the screen does, while the file of the next one loads. A screen that is
// still drawn may already have been left, and the person may come back to it before the other one ever opened.

const entryNow = () => window.history.state as { idx?: number; key?: string } | null;

/** Whether the browser is still at the entry of the history with this `key` (useLocation). */
export const stillAt = (key: string): boolean => {
  const entry = entryNow();
  // In the app, a link or a notice opens a screen by the hash (platform/native.ts): an entry the router did not write
  if (!entry && import.meta.env.VITE_ROUTER === 'hash') return key === 'default';
  // Without an index the router is not the one of the browser (a test in memory)
  return entry?.idx === undefined || (entry.key ?? 'default') === key;
};

const onPop = (tell: () => void) => {
  window.addEventListener('popstate', tell);
  return () => window.removeEventListener('popstate', tell);
};
/**
 * The same, for what is drawn: who goes back before the next screen opened is on the same entry again, and the router
 * draws nothing anew.
 */
export const useStillAt = (key: string): boolean => useSyncExternalStore(onPop, () => stillAt(key), () => true);

/**
 * Whether the page open now is this one. Who left while something was being sent, and came back before the answer, is
 * on another copy of the same page: it does not know that it was sent, and would send it again.
 */
export const atPath = (path: string): boolean => {
  const { hash, pathname } = window.location;
  return (hash.startsWith('#/') ? hash.slice(1).split('?')[0] : pathname) === path;
};

/**
 * Moves the person on when an answer arrives, only if they are still on the screen that asked, in any of its steps.
 * Who went to another one stays there; who comes back before it opened finds this same copy, and is moved then, or it
 * would wait for ever. `at` names an entry other than the one drawn, and `path` a page where it is right as well.
 */
export const useWhenHere = () => {
  const { key } = useLocation();
  const drawn = useRef<string | null>(null);
  const late = useRef<{ here: () => boolean; move: () => void }[]>([]);
  useLayoutEffect(() => {
    drawn.current = key;
    return () => {
      drawn.current = null;
    };
  }, [key]);
  useEffect(
    () =>
      onPop(() => {
        const due = late.current.filter(({ here }) => here());
        late.current = late.current.filter(item => !due.includes(item));
        due.forEach(({ move }) => move());
      }),
    [],
  );
  return useCallback((move: () => void, { at = drawn.current, path }: { at?: string | null; path?: string } = {}) => {
    const here = () => (at !== null && stillAt(at)) || (path !== undefined && atPath(path));
    if (here()) move();
    else late.current.push({ here, move });
  }, []);
};

/** The entry of the history opened by the last `goOn`, from any copy of the screen. */
let onward: string | undefined;
/** Tells the copy that is drawn that its answers were sent: another copy may have done it. */
let tell: ((path: string) => void) | undefined;

/**
 * `navigate` to the screen that comes after this one, and whether it is still loading: a tap then is a repeated one.
 * What was sent has a page (`sent`) that takes the place of this one: nothing is left to answer here, and who goes
 * back to a question before that page opened is moved on to it again.
 */
export const useGoOn = () => {
  const navigate = useNavigate();
  const { key } = useLocation();
  const [sent, setSent] = useState<string | null>(null);
  useEffect(() => {
    tell = setSent;
    return () => {
      if (tell === setSent) tell = undefined;
    };
  }, []);
  const goOn = (to: To, options?: NavigateOptions) => {
    navigate(to, options);
    onward = entryNow()?.key;
  };
  /** What was sent takes the place of the copy that is drawn, this one or another. */
  const goOnSent = (path: string) => {
    tell?.(path);
    goOn(path, { replace: true });
  };
  const again = useEffectEvent(() => {
    if (sent) goOn(sent, { replace: true });
  });
  useEffect(() => again(), [key]);
  return { goOn, goOnSent, going: () => onward !== undefined && onward !== key && entryNow()?.key === onward, sent, setSent };
};
