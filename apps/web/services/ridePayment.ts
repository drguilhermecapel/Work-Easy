import { db, invokeFunction, unwrapMaybe } from './client';

/** The Pix of a finished ride, as the payer sees it (plan CP-10). */
export interface RidePayment {
  state: string;
  amount_cents: number;
  refunded_cents: number;
  invoice_url: string | null;
}
export interface RideCheckoutAnswer {
  state: string;
  /** Read from the provider at each opening; null when it did not answer, and the page of the invoice remains. */
  pix?: { payload: string; image: string | null } | null;
}

/** Null when this ride is not paid by a direct Pix: orders, vouchers and split fares are on the full page. */
export const ridePaymentView = async (leg: string, simulation: boolean) =>
  unwrapMaybe<RidePayment>(await db().rpc(simulation ? 'ride_sandbox_payment_view' : 'ride_live_payment_view', { p_leg: leg }));

/**
 * Asks the provider about the charge of this ride, making it the first time. Repeating finds the same charge: the
 * server looks for it by the ride before sending another.
 */
export const openRideCheckout = (leg: string, simulation: boolean) =>
  invokeFunction<RideCheckoutAnswer>(simulation ? 'ride-sandbox-checkout' : 'ride-live-checkout', { leg_id: leg }, 30_000);

/** Only the page of an invoice of the provider itself is opened. */
export const rideInvoice = (url: string | null, simulation: boolean) =>
  url && (simulation ? /^https:\/\/sandbox\.asaas\.com\/i\/[\w-]+$/ : /^https:\/\/www\.asaas\.com\/i\/[\w-]+$/).test(url) ? url : null;
