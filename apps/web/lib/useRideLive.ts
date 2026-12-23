import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { loadRideLiveTransport, type RideLiveEvent, type RidePosition } from '../platform/rideLive';
import { db, unwrap } from '../services/client';
import { usePolling } from './usePolling';

// Plan DM-06: the ride as it happens. The private channel brings each change; while it is not delivering, the screen
// asks public.ride_progress every 5 seconds.

export interface RideProgress {
  status: string;
  /** What the driver said. */
  eta: string | null;
  /** When the car gets there, calculated by the server (plan CP-08); only in public.ride_trip_view. */
  forecast?: string | null;
  position: RidePosition | null;
  simulation: boolean;
  /** The name of the channel, or null when there is none to join (switched off, ride over, not one of the two). */
  topic?: string | null;
}

/** Between two reads while the channel does not deliver. */
export const RIDE_FALLBACK_MS = 5_000;
/** The channel does not promise delivery, so an open screen still asks from time to time. */
export const RIDE_SAFETY_MS = 20_000;
const IDLE_MS = 15_000;
/** The database shows no position older than this; neither does a screen that lost the network. */
const FRESH_MS = 120_000;
const UNDER_WAY = ['accepted', 'arriving', 'boarded'];
const OVER = ['completed', 'cancelled'];

/** Listens to one channel, and says whether it is delivering. */
export function useRideChannel(topic: string | null | undefined, onEvent: (event: RideLiveEvent) => void): boolean {
  const [liveTopic, setLiveTopic] = useState<string | null>(null);
  const listener = useRef(onEvent);
  useLayoutEffect(() => { listener.current = onEvent; });
  useEffect(() => {
    if (!topic) return;
    let active = true;
    let leave: (() => void) | undefined;
    loadRideLiveTransport().then(transport => {
      if (!active) return;
      leave = transport.open(topic, {
        onEvent: event => listener.current(event),
        onLive: live => setLiveTopic(live ? topic : null),
      });
    }).catch(() => undefined); // without the channel, the reads go on
    return () => {
      active = false;
      leave?.();
      setLiveTopic(null);
    };
  }, [topic]);
  return !!topic && liveTopic === topic;
}

interface State<T> {
  leg: string;
  progress: T | null;
  /** When the server last said something, on the clock of this device. */
  heard: number;
}

/**
 * A ride read by `ask` and kept up to date by its channel. When nothing could be read for a while, `stale` is true and
 * the position and the forecast go away; the rest of the last answer stays (the plate, for who is on the street).
 */
export function useRideFeed<T extends RideProgress>(leg: string, ask: (leg: string) => Promise<T>): { ready: boolean; live: boolean; stale: boolean; progress: T | null } {
  const [state, setState] = useState<State<T> | null>(null);
  const known = state?.leg === leg ? state : null;
  const progress = known?.progress ?? null;
  // One read at a time; a change that arrives during it asks for another
  const reading = useRef<{ leg: string; again: boolean } | null>(null);

  const read = () => {
    if (reading.current?.leg === leg) { reading.current.again = true; return; }
    const mine = { leg, again: false };
    reading.current = mine;
    const asked = Date.now();
    void ask(leg).then(
      answer => reading.current === mine && setState(old => {
        // A position that arrived by the channel during the read may be newer than the answer
        const sent = old?.leg === leg && old.heard >= asked ? old.progress?.position : null;
        const position = sent && Date.parse(sent.at) > Date.parse(answer.position?.at ?? '1970-01-01T00:00:00Z') ? sent : answer.position;
        return { leg, progress: { ...answer, position }, heard: Date.now() };
      }),
      () => reading.current === mine && setState(old =>
        old?.leg === leg && Date.now() - old.heard < FRESH_MS ? old
          : { leg, progress: old?.leg === leg && old.progress ? { ...old.progress, position: null, eta: null, forecast: null } : null, heard: 0 }),
    ).finally(() => {
      if (reading.current !== mine) return;
      reading.current = null;
      if (mine.again) latest.current();
    });
  };
  const latest = useRef(read);
  useLayoutEffect(() => { latest.current = read; });

  useEffect(() => {
    latest.current();
    return () => { reading.current = null; };
  }, [leg]);

  const live = useRideChannel(progress?.topic, event => {
    setState(old => {
      if (old?.leg !== leg || !old.progress) return old;
      if (event.kind === 'state') return { ...old, progress: { ...old.progress, status: event.status } };
      const before = old.progress.position;
      if (before && Date.parse(before.at) >= Date.parse(event.position.at)) return old;
      return { leg, heard: Date.now(), progress: { ...old.progress, status: event.status, eta: event.eta, forecast: event.forecast, position: event.position } };
    });
    if (event.kind === 'state') read();
  });
  // What changed between the read and the channel being ready
  useEffect(() => { if (live) latest.current(); }, [live]);

  const every = !progress || UNDER_WAY.includes(progress.status) ? (live ? RIDE_SAFETY_MS : RIDE_FALLBACK_MS) : IDLE_MS;
  usePolling(read, { enabled: !progress || !OVER.includes(progress.status), intervalMs: every, slowIntervalMs: every });

  return { ready: !!known, live, stale: known?.heard === 0, progress };
}

const rideProgress = async (leg: string) => unwrap<RideProgress>(await db().rpc('ride_progress', { p_leg: leg }));

/** State, word of the driver and position of a ride. `progress` is null when nothing could be read for a while. */
export function useRideLive(leg: string) {
  const { ready, live, stale, progress } = useRideFeed(leg, rideProgress);
  return { ready, live, progress: stale ? null : progress };
}
