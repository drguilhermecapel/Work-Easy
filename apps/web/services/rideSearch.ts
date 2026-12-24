import { db, unwrap } from './client';
import type { Ride, RideDashboard } from './rides';
import type { RideRequestPoint } from './rideRequest';

/** What the screen needs to go on with a search, also after opening again. */
export interface RideSearch {
  /** When the search began, in the clock of this device. */
  startedAt: number;
  option: string | null;
  fare_cents: number;
  /** Null when the server no longer keeps the points. */
  trip: { origin: RideRequestPoint; destination: RideRequestPoint } | null;
  /** The stops still ahead, in order (plan CP-12). */
  stops: RideRequestPoint[];
}

export async function rideSearchView(leg: string): Promise<RideSearch> {
  const v = unwrap<{ seconds: number; option: string | null; fare_cents: number; origin: RideRequestPoint | null; destination: RideRequestPoint | null; stops?: RideRequestPoint[] }>(
    await db().rpc('ride_search_view', { p_leg: leg }));
  return {
    startedAt: Date.now() - v.seconds * 1000,
    option: v.option,
    fare_cents: v.fare_cents,
    trip: v.origin && v.destination ? { origin: v.origin, destination: v.destination } : null,
    stops: v.stops ?? [],
  };
}

/**
 * Ends the search only while no driver accepted. Answers 'cancelled', or the state of the ride that a driver already
 * took, which stays as it is.
 */
export const stopRideSearch = async (leg: string, key: string) =>
  unwrap<string>(await db().rpc('ride_search_stop', { p_leg: leg, p_key: key }));

/** The leg of an immediate ride of this person, on its own and paid by them, in one of these states. */
const ownLeg = (rides: RideDashboard['rides'] | undefined, userId: string, states: string[], dispatch?: string) => {
  const ride = (rides ?? []).find((r: Ride) => r.passenger_id === userId && !r.booking_id && !r.scheduled_at &&
    r.legs.length === 1 && states.includes(r.legs[0].status) && r.legs[0].payer === 'passenger' && !r.legs[0].funding &&
    (!dispatch || r.legs[0].dispatch_state === dispatch));
  return ride?.legs[0] ?? null;
};
/** Still looks for a driver. */
export const searchingLeg = (rides: RideDashboard['rides'] | undefined, userId: string) => ownLeg(rides, userId, ['requested']);
/** Ended by the server because nobody accepted in time (plan DM-03). */
export const unansweredLeg = (rides: RideDashboard['rides'] | undefined, userId: string) => ownLeg(rides, userId, ['cancelled'], 'no_driver');
/** Has a driver, and nobody got in yet (plan CP-07). */
export const arrivingLeg = (rides: RideDashboard['rides'] | undefined, userId: string) => ownLeg(rides, userId, ['accepted', 'arriving']);
/** The passenger is in the car (plan CP-08). */
export const boardedLeg = (rides: RideDashboard['rides'] | undefined, userId: string) => ownLeg(rides, userId, ['boarded']);
