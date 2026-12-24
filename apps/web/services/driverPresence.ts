import { db, unwrap, unwrapMaybe } from './client';

/** Plan DM-02: whether this person may go online by the app, before anything is asked of the device. */
export interface DriverPresence {
  available: boolean;
  consented: boolean;
  online: boolean;
  shift_until: string | null;
}
/** What became of the measurement of a heartbeat (private.store_driver_position). */
export type PositionOutcome = 'stored' | 'none' | 'imprecise' | 'stale' | 'outside' | 'discarded';
export interface Heartbeat {
  online: boolean;
  reason?: 'driver' | 'silence' | 'shift' | 'other';
  next_seconds?: number;
  position?: PositionOutcome;
  offer?: { leg: string; expires_at: string } | null;
  leg?: { id: string; status: string } | null;
}
/** Answer of driver_go_online, which only the native layer calls (platform/driverPresence.ts). */
export interface WentOnline {
  area: string;
  shift_until: string;
  position: PositionOutcome;
  next_seconds: number;
}

/** Null for who is not a driver. */
export const readDriverPresence = async (): Promise<DriverPresence | null> =>
  unwrapMaybe<DriverPresence>(await db().rpc('driver_presence'));

export const goOffline = async (withdrawConsent = false): Promise<void> => {
  unwrap(await db().rpc('driver_go_offline', { p_withdraw_consent: withdrawConsent }));
};
