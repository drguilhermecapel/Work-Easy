import { AppError } from '../lib/errors';
import { db, unwrap, unwrapMaybe } from './client';

// Plan SC-12: an urgent request offered to several providers at once. The first who accepts takes it.

export interface CallRange {
  price_min_cents: number;
  price_max_cents: number;
}

/** The price range of who can be called now, or null when there is no one (or the switch is off). */
export const callNowRange = async (occupationSlug: string, neighborhoodId: string): Promise<CallRange | null> =>
  unwrap<CallRange[]>(await db().rpc('call_now_range', { p_occupation: occupationSlug, p_neighborhood: neighborhoodId }))[0] ?? null;

/** Calls for an open request, never above the highest price the person saw. Returns how many were told. */
export const callNow = async (requestId: string, maxPriceCents: number): Promise<number> =>
  Number(unwrapMaybe<unknown>(await db().rpc('call_now', { p_request: requestId, p_max_price_cents: maxPriceCents })) ?? 0) || 0;

/** What the client reads of the call (request_live_status). */
export interface RequestCall {
  told: number;
  endsAt: string;
  live: boolean;
  booking: { id: string; firstName: string; arrivesBy: string; priceCents: number } | null;
}

export const asRequestCall = (raw: unknown): RequestCall | null => {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  const booking = value.booking as Record<string, unknown> | null | undefined;
  return {
    told: Number(value.told ?? 0) || 0,
    endsAt: String(value.ends_at ?? ''),
    live: value.live === true,
    booking: booking
      ? {
          id: String(booking.id),
          firstName: String(booking.first_name ?? ''),
          arrivesBy: String(booking.arrives_by ?? ''),
          priceCents: Number(booking.price_cents ?? 0),
        }
      : null,
  };
};

/** A call waiting for this provider's answer (my_request_offers): never the client's name or contact. */
export interface RequestOffer {
  id: string;
  request_id: string;
  occupation_slug: string;
  neighborhood_name: string;
  description: string;
  price_cents: number;
  fee_cents: number;
  duration_minutes: number;
  expires_at: string;
}

export const ARRIVALS = [30, 60, 90] as const;
export type Arrival = (typeof ARRIVALS)[number];

export const listMyOffers = async (): Promise<RequestOffer[]> => unwrap<RequestOffer[]>(await db().rpc('my_request_offers'));

/** The first who accepts takes it; the others read that the request is no longer open. */
export const acceptOffer = async (offerId: string, arrival: Arrival): Promise<string> => {
  const id = unwrapMaybe<unknown>(await db().rpc('accept_request_offer', { p_offer: offerId, p_arrival_minutes: arrival }));
  if (typeof id !== 'string') throw new AppError('unknown');
  return id;
};

export const declineOffer = async (offerId: string): Promise<void> => {
  unwrapMaybe(await db().rpc('decline_request_offer', { p_offer: offerId }));
};
