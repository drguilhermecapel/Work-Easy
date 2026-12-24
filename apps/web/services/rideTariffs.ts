import type { StateRecord } from './rideActivation';

// The prices of the rides (plan DM-12, 20261222320001): two domains of the release console. The server checks every rule
// and does the same sum of the example; here it is only the preview, before the proposal exists.

export interface RidePrices {
  base_cents: number;
  km_cents: number;
  minute_cents: number;
  minimum_cents: number;
  /** 1000 = 10%, or none. */
  commission_bps: number;
}
export interface RideTariff extends RidePrices {
  valid_from: string;
  example_cents: number;
  started: boolean;
  /** Who and why; null in a version written by a script. */
  reason: string | null;
  proposer_label: string | null;
  approver_label: string | null;
  decided_at: string | null;
}
export interface ClassSurcharge { area: string; code: string; label: string; surcharge_cents: number }

/** How long a driver waits at the pickup, in one market (plan DM-13). */
export interface WaitRule { market: string; enabled: boolean; no_show_minutes: number | null }

export const PRICE_DOMAINS = ['tariff', 'class_surcharge', 'cancellation_rule'];
export const isPriceDomain = (domain: string) => PRICE_DOMAINS.includes(domain);

/** 5 km and 15 minutes, by the sum of the quote (private.ride_tariff_view). */
export const exampleFare = (p: RidePrices) => Math.max(p.minimum_cents, p.base_cents + 5 * p.km_cents + 15 * p.minute_cents);

const FIELDS = ['base_cents', 'km_cents', 'minute_cents', 'minimum_cents'] as const;
export const pricesOf = (p: RidePrices): RidePrices & StateRecord => ({
  base_cents: p.base_cents, km_cents: p.km_cents, minute_cents: p.minute_cents, minimum_cents: p.minimum_cents, commission_bps: p.commission_bps,
});

/** Above this, the screen asks again before the proposal leaves. */
export const BIG_CHANGE = 0.3;
/** The example or any of the four values moves by more than 30%, or the commission changes. */
export const isBigChange = (from: RidePrices, to: RidePrices) => {
  const big = (a: number, b: number) => a !== b && (a === 0 || Math.abs(b - a) / a > BIG_CHANGE);
  return from.commission_bps !== to.commission_bps || big(exampleFare(from), exampleFare(to)) || FIELDS.some(f => big(from[f], to[f]));
};

/** The version that holds until `start`; the list comes with the newest first. */
export const tariffBefore = (list: readonly RideTariff[], start: string | null) =>
  list.find(t => (start ? Date.parse(t.valid_from) < Date.parse(start) : t.started));
