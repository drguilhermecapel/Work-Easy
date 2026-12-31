import type { TrustStatus } from './rideSafety';
import type { Json } from '../lib/database.types';
import { trackStep } from '../lib/journey';
import { db, unwrap } from './client';

/** Who a request may name as payer of a leg. */
export type RidePayer = 'passenger' | 'client' | 'provider';
/** A leg paid under a mandate reads the mandate kind instead: who asked the ride, the family group or the companion. */
export type RideMandateKind = 'sponsor' | 'family' | 'companion';
export type RidePayerLabel = RidePayer | RideMandateKind;
/**
 * Who a funded quote or leg is to the viewer (O17 stage 5). `payer`: another person pays under a
 * mandate; `voucher`: a company funds part of it and the rider stays the payer. The planned
 * cents come only to who sees the price.
 */
export interface RideFunding {
  kind: 'payer' | 'voucher';
  mandate_kind: RideMandateKind | null;
  role: 'rider' | 'payer' | 'operator';
  account_id: string | null;
  account_name: string | null;
  voucher_cents?: number;
  excess_cents?: number;
}
export type DriverAction = 'arriving' | 'boarded' | 'completed' | 'cancelled' | 'unknown';

export interface RideLegInput {
  origin: string;
  destination: string;
  payer: RidePayer;
  pickup_at?: string;
  replaces?: string;
  route_id?: string;
  next_booking_id?: string;
  extras?: string[];
}

export interface PricedLeg extends Omit<RideLegInput, 'payer'> {
  payer: RidePayerLabel;
  seq: number;
  duration_minutes?: number;
  approach_minutes?: number;
  eta_observed_at?: string;
  ride_class?: string;
  meters?: number;
  fare_cents: number | null;
  fee_cents: number | null;
  driver_cents: number | null;
  extras_cents: number | null;
  limit_cents: number | null;
  /** Company share and rider share of a voucher-funded leg, for who sees the price. */
  voucher_cents?: number;
  excess_cents?: number;
  /** Stage 6, on quote legs only: the hourly block of the quote (code and minutes). */
  block?: string;
  block_minutes?: number;
  /** Stage 6, on quote legs only: a trip between municipalities, with the driver's empty return inside the fare. */
  intercity?: boolean;
  empty_return_cents?: number | null;
}

export interface RideLeg extends PricedLeg {
  id: string;
  status: string;
  /** Only for who drives and for the operation; null for anybody else, also with a driver. `status` says if there is one. */
  driver_id: string | null;
  can_cancel: boolean;
  dispatch_state?: string;
  can_review_no_show?: boolean;
  pickup_estimate?: string | null;
  can_requote?: boolean;
  can_view_driver_identity?: boolean;
  funding?: RideFunding;
}

export interface RideQuote {
  id: string;
  booking_id: string | null;
  environment?: 'simulation' | 'live';
  expires_at: string;
  /** Null for a rider whose ride somebody else pays: the price stays with the payer. */
  total_cents: number | null;
  status: string;
  legs: PricedLeg[];
  accepted_by_me: boolean;
  required_from_me: boolean;
  funding?: RideFunding | null;
}

export interface Ride {
  id: string;
  /** Only for who travels and for the operation. Null for who pays, hired the service or drives: the passenger is somebody else. */
  passenger_id?: string | null;
  in_my_journeys?: boolean;
  kind: string;
  status: string;
  scheduled_at: string | null;
  booking_id: string | null;
  legs: RideLeg[];
}

export interface DriverShift {
  id: string;
  area: string;
  starts_at: string;
  ends_at: string;
}

export interface DriverProfile {
  shifts?: DriverShift[];
  status: string;
  vehicle: string;
  valid_until: string | null;
  online: boolean;
  /** Decided by the safety desk. They are here too because a restriction takes the driver off the trips that did not start. */
  restrictions?: TrustStatus['restrictions'];
}

export interface RideDashboard {
  enabled: boolean;
  quote_enabled: boolean;
  dispatch_enabled: boolean;
  dispatch_waves?: boolean;
  external_navigation?: boolean;
  /** The time of the server when it answered, and how far ahead of this phone its clock is. */
  now?: string;
  clock_ms?: number;
  simulation: boolean;
  areas: string[];
  extra_options?: { code: string; label: string; cents: number }[];
  driver: DriverProfile | null;
  /** The finished ride this person still has to pay by Pix; it holds the next request (plan CP-10). */
  unpaid_leg?: string | null;
  rides: Ride[];
  quotes: RideQuote[];
  reviews: { driver_id: string; vehicle: string; status: string; valid_until: string | null }[];
  /** Destination, value and size of the trip are null until the signal "offer_details" is on (plan DM-05). */
  offers: { leg_id: string; origin: string; destination: string | null; pickup_at: string | null; driver_cents: number | null; approach_minutes?: number | null; approach_meters?: number; expires_at?: string; trip_minutes?: number | null; trip_meters?: number | null; cost_cents?: number | null; scheduled?: boolean }[];
}

export const getRideDashboard = async (): Promise<RideDashboard> => {
  const sent = Date.now();
  const panel = unwrap<RideDashboard>(await db().rpc('ride_dashboard'));
  // The server wrote its time about halfway between the question and the answer
  return panel?.now ? { ...panel, clock_ms: Date.parse(panel.now) - (sent + Date.now()) / 2 } : panel;
};

export const quoteRide = async (key: string, booking: string | null, scheduledAt: string | null, legs: RideLegInput[]) => {
  trackStep('corrida', 'preco', 'start', { hasAccount: true });
  // These SQL parameters accept JSON null via PostgREST, which emits non-null scalar argument types.
  const result = await db().rpc('ride_quote', {
    p_key: key,
    p_booking: booking as string,
    p_scheduled_at: scheduledAt as string,
    p_legs: legs.map(leg => ({ ...leg })) satisfies Json,
  });
  const quote = unwrap<Pick<RideQuote, 'id' | 'expires_at' | 'total_cents' | 'legs'>>(result);
  trackStep('corrida', 'preco', 'done', { hasAccount: true });
  return quote;
};

export const consentToRide = async (id: string, accept: boolean) => {
  if (accept) trackStep('corrida', 'pedida', 'start', { hasAccount: true });
  const answer = unwrap<{ ride_id: string | null; status: string }>(await db().rpc('ride_consent', { p_quote: id, p_accept: accept }));
  if (accept) {
    trackStep('corrida', 'pedida', 'done', { hasAccount: true });
    trackStep('corrida', 'jornada', 'done', { hasAccount: true });
  }
  return answer;
};

export const applyDriver = async (vehicle: string) =>
  unwrap(await db().rpc('ride_apply_driver', { p_vehicle: vehicle }));

export const reviewDriver = async (driverId: string, approve: boolean, validUntil: string | null) =>
  unwrap(await db().rpc('ride_review_driver', { p_driver: driverId, p_approve: approve, p_valid_until: validUntil as string }));

export const setDriverOnline = async (online: boolean) =>
  unwrap(await db().rpc('ride_set_online', { p_online: online }));

export const acceptRideOffer = async (legId: string, key: string) =>
  unwrap(await db().rpc('ride_accept_offer', { p_leg: legId, p_key: key }));

export const declineRideOffer = async (legId: string, key: string) =>
  unwrap(await db().rpc('ride_decline_offer', { p_leg: legId, p_key: key }));

export const transitionRide = async (legId: string, to: DriverAction, key: string) =>
  unwrap(await db().rpc('ride_transition', { p_leg: legId, p_to: to, p_key: key }));

export const resolveRide = async (legId: string, to: 'cancelled' | 'completed', key: string) =>
  unwrap(await db().rpc('ride_resolve', { p_leg: legId, p_to: to, p_key: key }));

export const resolveCompletedRide = async (legId:string, key:string, evidenceRef:string, boardedAt:string, endedAt:string) =>
  unwrap(await db().rpc('ride_resolve_with_evidence',{
    p_leg:legId, p_key:key, p_evidence_ref:evidenceRef, p_boarded_at:boardedAt, p_ended_at:endedAt,
  }));


export const configureDriverShift = async (area: string, from: string, until: string) =>
  unwrap(await db().rpc('ride_configure_shift', { p_area: area, p_from: from, p_until: until }));

export const removeDriverShift = async (id: string) =>
  unwrap(await db().rpc('ride_remove_shift', { p_shift: id }));
