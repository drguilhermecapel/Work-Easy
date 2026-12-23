import type { RidePosition } from '../platform/rideLive';
import { db, unwrap, unwrapMaybe } from './client';

/** The trip as somebody with the link sees it (plan CP-09): no surname, telephone, address or exact place. */
export interface PublicTrip {
  status: string;
  simulation: boolean;
  forecast: string | null;
  expires_at: string;
  /** Rounded by the server to about 1 km. */
  position: RidePosition | null;
  driver: { name: string; model: string; plate: string; color: string | null } | null;
  /** Milliseconds to add to the clock of this device to have the one of the server. */
  skew: number;
}

/** The link is told once: the server keeps only its hash. */
export const createRideLink = async (leg: string) =>
  unwrap<{ token: string; expires_at: string }>(await db().rpc('ride_share_link', { p_leg: leg }));

export const stopRideLinks = async (leg: string) => unwrap<boolean>(await db().rpc('ride_share_link_stop', { p_leg: leg }));

/** Null when the link is wrong, ended or stopped; the server does not say which. */
export async function readPublicTrip(token: string): Promise<PublicTrip | null> {
  const trip = unwrapMaybe<Omit<PublicTrip, 'skew'> & { now: string }>(await db().rpc('ride_public_progress', { p_token: token }));
  if (!trip) return null;
  const { now, ...rest } = trip;
  return { ...rest, skew: Date.parse(now) - Date.now() };
}
