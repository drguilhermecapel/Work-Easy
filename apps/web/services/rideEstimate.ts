import { db, invokeFunction, unwrap } from './client';
import type { ClassOption, Geometry } from './rideLocalMap';

/** One way to ride, as the estimate shows it. The price is the server's, the same the quote charges. */
export type EstimateOption = Pick<ClassOption, 'code' | 'label' | 'fare_cents' | 'available' | 'approach_minutes' | 'duration_minutes'>;
export type RideEstimate =
  /** The WorkEasy network does not serve these points now. */
  | { network: false }
  | {
      network: true;
      route: { meters: number; minutes: number; geometry: Geometry };
      /** In the order of the market, unavailable ones included. */
      options: EstimateOption[];
      currency: string;
      market: string;
    };
export interface EstimatePoint {
  lat: number;
  lng: number;
}

// The router alone may take 8 s; the usual answer is far quicker.
const ESTIMATE_TIMEOUT_MS = 15000;

/** Route, price and arrival between two points (plan CP-04). Only the coordinates are sent, and nothing is stored. */
export const estimateRide = (origin: EstimatePoint, destination: EstimatePoint, signal?: AbortSignal) =>
  invokeFunction<RideEstimate>('ride-estimate', {
    origin: { lat: origin.lat, lng: origin.lng },
    destination: { lat: destination.lat, lng: destination.lng },
  }, ESTIMATE_TIMEOUT_MS, signal);

/** Whether a visitor may see prices now. Read before any point is sent: while false, no coordinate leaves the device. */
export const guestPriceOpen = async () => unwrap<boolean>(await db().rpc('ride_guest_price_open'));
