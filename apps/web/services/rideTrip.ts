import { db, unwrap } from './client';
import { getDossierPhoto, type DriverIdentity } from './driverDossier';
import type { RideProgress } from '../lib/useRideLive';

/** The driver on the way, as the passenger sees it (plan CP-07), and the car on the map (plan CP-08). */
export interface RideTrip extends RideProgress {
  arrived_at: string | null;
  driver: DriverIdentity | null;
  /** On the trip only: whether it may be shown by a link, and until when somebody can be looking (plan CP-09). */
  share?: { open: boolean; until: string | null } | null;
  /** Milliseconds to add to the clock of this device to have the one of the server. */
  skew: number;
}

export async function rideTripView(leg: string): Promise<RideTrip> {
  const { now, ...trip } = unwrap<Omit<RideTrip, 'skew'> & { now?: string }>(await db().rpc('ride_trip_view', { p_leg: leg }));
  return { ...trip, skew: now ? Date.parse(now) - Date.now() : 0 };
}

/**
 * The picture itself. The site only shows images of its own address (CSP), so the signed address is read here,
 * and not kept in the browser's cache.
 */
export async function dossierPhotoBlob(file: string, leg?: string): Promise<Blob> {
  const { url } = await getDossierPhoto(file, leg);
  const response = await fetch(url, { cache: 'no-store', referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error('photo_unavailable');
  return response.blob();
}
