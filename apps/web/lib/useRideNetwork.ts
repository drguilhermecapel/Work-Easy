import { useCallback, useEffect, useState } from 'react';
import { rideNetworkOpen } from '../services/rideInterest';
import { backendEnabled } from './supabase';

// Whether the WorkEasy network takes rides now (DD235), read once and shared by the menu, the Home card, the search
// and the driver's door, so none of them sends a person to a screen that can only say no. The last answer stays on
// the device, so the menu does not change under the finger. Until the server says "open", the answer is closed.

const KEY = 'we-corrida-aberta';
// An answer is used for 4 minutes and a page left open looks again every minute, so whoever has the site open when the
// owner opens the rides sees them in 5 minutes at most (docs/operacao/34)
const FRESH_MS = 4 * 60 * 1000;
const LOOK_MS = 60 * 1000;
/** A server that does not answer counts as a failure after this long: no screen waits for ever. */
export const WAIT_MS = 8000;

const remembered = (): boolean => {
  try {
    return window.localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};

const remember = (open: boolean) => {
  try {
    window.localStorage.setItem(KEY, open ? '1' : '0');
  } catch {
    // Private browsing: the next visit asks again
  }
};

let last: { at: number; answer: Promise<boolean | null> } | undefined;

const read = (): Promise<boolean | null> => {
  if (!backendEnabled) return Promise.resolve(null);
  if (!last || Date.now() - last.at > FRESH_MS) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('late')), WAIT_MS);
    });
    const answer = Promise.race([rideNetworkOpen(), late])
      .then(
        open => {
          remember(open === true);
          return open === true;
        },
        () => {
          last = undefined; // a failure is no answer: the next screen asks again
          return null;
        },
      )
      .finally(() => clearTimeout(timer));
    last = { at: Date.now(), answer };
  }
  return last.answer;
};

/** Forgets the answer, so the next screen asks the server again (between tests). */
export const forgetRideNetwork = (): void => {
  last = undefined;
};

export interface RideNetwork {
  /** Rides are being taken. False while nobody has said so. */
  open: boolean;
  /** The first answer has not arrived yet. */
  loading: boolean;
  /** The server did not answer: `open` is what this device last saw. */
  failed: boolean;
  /** "Tentar de novo". */
  retry: () => void;
}

export const useRideNetwork = (): RideNetwork => {
  const [state, setState] = useState(() => ({ open: remembered(), loading: backendEnabled, failed: false }));
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let alive = true;
    const ask = () => void read().then(open => {
      if (!alive) return;
      // Only a reading that somebody waits for can fail on the screen: one that fails behind it changes nothing
      if (open !== null) setState({ open, loading: false, failed: false });
      else setState(now => (now.loading ? { ...now, loading: false, failed: true } : now));
    });
    const look = () => {
      if (document.visibilityState === 'visible') ask();
    };
    ask();
    const timer = window.setInterval(look, LOOK_MS);
    document.addEventListener('visibilitychange', look);
    return () => {
      alive = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', look);
    };
  }, [tries]);
  const retry = useCallback(() => {
    forgetRideNetwork();
    setState(now => ({ ...now, loading: true, failed: false }));
    setTries(count => count + 1);
  }, []);
  return { ...state, retry };
};
