import { db, unwrap } from './client';
import { getDossierPhoto, type DriverIdentity } from './driverDossier';

/** The driver on the way, as the passenger sees it (plan CP-07). No position: that is CP-08. */
export interface RideTrip {
  status: string;
  /** What the driver reported; null when there is none or it is old. */
  eta: string | null;
  arrived_at: string | null;
  simulation: boolean;
  driver: DriverIdentity | null;
  /** Channel of the ride (DM-06); null when there is none to join. */
  topic?: string | null;
}

export const rideTripView = async (leg: string) => unwrap<RideTrip>(await db().rpc('ride_trip_view', { p_leg: leg }));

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
