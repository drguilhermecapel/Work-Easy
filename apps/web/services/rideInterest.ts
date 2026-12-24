import type { ExternalRideOption } from './rideExternal';
import { db, unwrap } from './client';

// Plan CP-03 (20261221130001): "Avise-me quando chegar" and the list of other apps for a visitor.

/** A cell the person follows: the point rounded to 2 decimal places (about 1 km). */
export interface RideInterestCell {
  lat: number;
  lng: number;
  created_at?: string;
}

/** Rounded here and again on the server: no finer point ever leaves the device. */
export const roundCell = (value: number) => Math.round(value * 100) / 100;

export const notifyMe = async (point: { lat: number; lng: number }) =>
  unwrap<RideInterestCell & { created: boolean }>(await db().rpc('ride_notify_me', {
    p_point: { lat: roundCell(point.lat), lng: roundCell(point.lng) },
  }));

export const notifyMeStatus = async () => unwrap<RideInterestCell[]>(await db().rpc('ride_notify_me_status'));

export const cancelNotifyMe = async () => unwrap<number>(await db().rpc('ride_notify_me_cancel'));

/**
 * The other apps a visitor may open without an account. Empty while the direct entry or the visitor switch
 * (ride_guest_external_enabled, decision 18) is off. Nothing is recorded for a visitor.
 */
export const externalRideDirectPublic = async () => unwrap<ExternalRideOption[]>(await db().rpc('ride_external_direct_public'));
