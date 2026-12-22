// What the screens know about the driver online (plan DM-02). Apart from driverPresence.ts, so that a screen that only asks
// "is this phone online?" does not load the GPS and the heartbeat.

import { useSyncExternalStore } from 'react';
import type { online as copy } from '../copy/corrida/online';

export type PresenceProblem = keyof typeof copy.problemas;
export type PresenceNotice = keyof typeof copy.avisos;
export interface PresenceState {
  status: 'offline' | 'starting' | 'online' | 'reconnecting';
  problem: PresenceProblem | null;
  notice: PresenceNotice | null;
  until: string | null;
  /** This phone rings for a new offer with the screen locked. */
  alerts: boolean;
  /** The leg offered now, so that an open screen reads its offers again. */
  offer: string | null;
  /** Counts the notices that arrived on this phone (plan DM-05): each one is a reason to read the panel again. */
  pushed: number;
}
export const OFFLINE: PresenceState = { status: 'offline', problem: null, notice: null, until: null, alerts: false, offer: null, pushed: 0 };

let state = OFFLINE;
const listeners = new Set<() => void>();
export const setPresence = (next: Partial<PresenceState>) => {
  if ((Object.keys(next) as (keyof PresenceState)[]).every(key => state[key] === next[key])) return;
  state = { ...state, ...next };
  listeners.forEach(listener => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const presenceState = () => state;
export const usePresence = () => useSyncExternalStore(subscribe, presenceState);
