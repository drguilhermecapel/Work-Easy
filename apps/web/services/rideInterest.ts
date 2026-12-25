import { db, unwrap } from './client';

// Whether there is a network to ask for a ride (DD235), and the way out for who asked to be told when the rides arrive
// (plan CP-03, 20261221130001). No screen offers that notice while nobody sends it; the server keeps what was asked.

/** The regions the person asked about: points rounded to 2 decimal places (about 1 km). */
export const notifyMeStatus = async () => unwrap<{ lat: number; lng: number }[]>(await db().rpc('ride_notify_me_status'));

export const cancelNotifyMe = async () => unwrap<number>(await db().rpc('ride_notify_me_cancel'));

/** Whether the WorkEasy network takes ride requests now (DD235). Needs no account and sends nothing. */
export const rideNetworkOpen = async () => unwrap<boolean>(await db().rpc('ride_network_open'));
