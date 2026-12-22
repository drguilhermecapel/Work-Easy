import { useEffect, useState } from 'react';
import { toAppError } from '../../../lib/errors';
import { safety } from '../../../services/rideSafety';

/** The server keeps a code for 10 minutes; a new one is asked for a little before. */
const VALID_MS = 10 * 60_000 - 5_000;
/** The server refuses a second code within 20 seconds. */
const WAIT_MS = 21_000;
/** Refusals that waiting does not solve. */
const FINAL = ['ride_identity_verification_required', 'ride_pin_unavailable', 'not_allowed'];

interface Code { pin: string; until: number }
// Outside the component: opening the screen again must not cancel the code the driver may already have heard.
const held = new Map<string, Code>();
const asking = new Map<string, Promise<Code>>();

const ask = (leg: string): Promise<Code> => {
  const current = asking.get(leg);
  if (current) return current;
  // Counted from here, because the clock of the device may differ from the server's
  const started = Date.now();
  const next = safety.pin(leg).then(({ pin }) => {
    const code = { pin, until: started + VALID_MS };
    held.set(leg, code);
    return code;
  }).finally(() => asking.delete(leg));
  asking.set(leg, next);
  return next;
};
const valid = (leg: string) => {
  const code = held.get(leg);
  return code && code.until > Date.now() ? code : null;
};

/** The boarding code, asked for without a tap and again when it runs out, only while the screen is visible. */
export function useBoardingCode(leg: string): { pin: string | null; failure: 'waiting' | 'final' | null } {
  const [pin, setPin] = useState(() => valid(leg)?.pin ?? null);
  const [failure, setFailure] = useState<'waiting' | 'final' | null>(null);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let next = 0;
    const later = (at: number) => {
      next = at;
      clearTimeout(timer);
      timer = setTimeout(() => void run(), Math.max(0, at - Date.now()));
    };
    const run = async () => {
      if (!active || document.visibilityState === 'hidden') return;
      const current = valid(leg);
      if (current) return later(current.until);
      setPin(null);
      next = Infinity;
      try {
        const code = await ask(leg);
        if (!active) return;
        setPin(code.pin);
        setFailure(null);
        later(code.until);
      } catch (error) {
        if (!active) return;
        const final = FINAL.includes(toAppError(error).code);
        setFailure(final ? 'final' : 'waiting');
        if (!final) later(Date.now() + WAIT_MS);
      }
    };
    const shown = () => { if (document.visibilityState !== 'hidden' && Date.now() >= next) void run(); };
    void run();
    document.addEventListener('visibilitychange', shown);
    return () => {
      active = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', shown);
    };
  }, [leg]);
  return { pin, failure };
}
