import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

interface TrailState { trilha?: { id: string; n: number } }

/**
 * Each question of one screen as an entry of the history, so that the phone's own Back returns one question instead of
 * leaving with everything that was answered (O35). The history keeps only a number: the answers, with the addresses,
 * stay in the memory of this screen (the rule of lib/rideDraft.ts). `now` is what is on the screen, `show` puts it back.
 */
export function useTrail<S>(on: boolean, now: S, show: (screen: S) => void) {
  const navigate = useNavigate();
  const { key, state, pathname, search, hash } = useLocation();
  const [id] = useState(() => crypto.randomUUID());
  const [first] = useState(key);
  const mark = (state as TrailState | null)?.trilha;
  // An entry of an earlier copy of this screen (a reload, a sign-in on the way) has nothing in memory to show
  const n = !on ? 0 : mark?.id === id ? mark.n : mark && key !== first ? -1 : 0;
  const at = useRef(0);
  const kept = useRef(new Map<number, S>());
  /** The next change of entry was made by this screen, which already shows what it has to. */
  const own = useRef(false);
  /** The person may be on another page when a late answer calls these: their page stays. */
  const here = useRef(false);
  /** A second tap before the first Back arrives is the same tap. */
  const leaving = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => { here.current = false; };
  }, []);

  /** Going back over the entries of an earlier copy, all the way to the page before them. */
  const skipping = useRef(false);

  const moved = useEffectEvent((to: number) => {
    leaving.current = false;
    if (own.current) {
      own.current = false;
      at.current = to;
      return;
    }
    const skipped = skipping.current;
    skipping.current = false;
    const screen = kept.current.get(to);
    if (to < 0 || (skipped && to === at.current)) {
      skipping.current = to < 0;
      return void navigate(-1);
    }
    if (to === at.current) return;
    if (!screen) return void navigate(-1);
    kept.current.set(at.current, now);
    at.current = to;
    show(screen);
  });
  // The key too: several entries of an earlier copy are one after the other, all of them without a screen
  useEffect(() => moved(n), [n, key]);

  return {
    /** Call it before showing the next question: Back returns to what is on the screen now. */
    push: () => {
      if (!on || !here.current) return;
      kept.current.set(at.current, now);
      own.current = true;
      navigate({ pathname, search, hash }, { state: { trilha: { id, n: at.current + 1 } } satisfies TrailState });
    },
    /** One question back, as the phone's button; false when this is the first one. */
    back: () => {
      if (!at.current) return false;
      if (here.current && !leaving.current) navigate(-1);
      leaving.current = true;
      return true;
    },
    /** The questions are over: the entries they opened go away, and what is on the screen stays. */
    end: () => {
      if (!at.current || !here.current) return;
      own.current = true;
      navigate(-at.current);
    },
    /** What this entry was opened for is done: it goes away, and what is on the screen now takes the one before it. */
    close: () => {
      if (!at.current || !here.current) return;
      own.current = true;
      navigate(-1);
    },
    /** Something learnt meanwhile that the earlier screens should also have. */
    amend: (change: (screen: S) => S) => kept.current.forEach((screen, place) => kept.current.set(place, change(screen))),
    /** This entry takes another address, to be found again after another page. */
    replace: (to: string) => {
      if (!here.current) return;
      own.current = true;
      navigate(to, { replace: true });
    },
  };
}
