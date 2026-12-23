import { db, invokeFunction, unwrapMaybe } from './client';
import { rideOrders, type Order } from './rideOrders';

/** The Pix of a finished ride, as the payer sees it (plan CP-10). */
export interface RidePayment {
  state: string;
  amount_cents: number;
  refunded_cents: number;
  invoice_url: string | null;
  /**
   * Paid as an order (plan CP-11): the only way of paying that also takes a tip. Used where tips are released for the
   * ride; `null` while the order is not open yet.
   */
  order?: string | null;
}
export interface RidePix { payload: string; image: string | null }
export interface RideCheckoutAnswer {
  state: string;
  /** Read from the provider at each opening; null when it did not answer, and the page of the invoice remains. */
  pix?: RidePix | null;
}

const orderState = (o: Order) =>
  o.refunded > 0 ? (o.refunded >= o.total ? 'refunded' : 'partial_refund') : o.status === 'open' ? 'available' : o.status;

export const directPaymentView = async (leg: string, simulation: boolean) =>
  unwrapMaybe<RidePayment>(await db().rpc(simulation ? 'ride_sandbox_payment_view' : 'ride_live_payment_view', { p_leg: leg }));

/** Null when this ride is not paid by a Pix of this person: cards, cash and vouchers are on the full page. */
export async function ridePaymentView(leg: string, simulation: boolean): Promise<RidePayment | null> {
  const direct = await directPaymentView(leg, simulation);
  // A charge already made goes on where it is
  if (direct && direct.state !== 'available') return direct;
  let desk;
  try {
    desk = await rideOrders.desk(leg);
  } catch (problem) {
    if (direct) return direct;
    throw problem;
  }
  if (desk?.has_plan) {
    const fare = desk.orders.find(o => o.mine && o.component === 'fare' && o.method === 'pix');
    return fare ? { state: orderState(fare), amount_cents: fare.total - (fare.status === 'open' ? fare.received : 0), refunded_cents: fare.refunded, invoice_url: fare.invoice, order: fare.id } : null;
  }
  return direct && desk?.can_open && desk.methods.includes('pix') && desk.methods.includes('tips') ? { ...direct, order: null } : direct;
}

const orderCheckout = (order: string) => invokeFunction<RideCheckoutAnswer>('ride-order-checkout', { leg_id: order }, 30_000);

/**
 * Asks the provider about the charge of this ride, making it the first time. Repeating finds the same charge: the
 * server looks for it by the ride before sending another.
 */
export async function openRideCheckout(leg: string, simulation: boolean, order?: string | null) {
  if (order !== undefined) return orderCheckout(order ?? await rideOrders.open(leg, 'pix'));
  return invokeFunction<RideCheckoutAnswer>(simulation ? 'ride-sandbox-checkout' : 'ride-live-checkout', { leg_id: leg }, 30_000);
}

/** The tip of this person for this ride, and whether one can still be given (plan CP-11). */
export async function rideTip(leg: string): Promise<{ open: boolean; order: Order | null }> {
  const desk = await rideOrders.desk(leg);
  const mine = desk?.orders.filter(o => o.mine && o.leg_id === leg) ?? [];
  const order = mine.find(o => o.component === 'tip') ?? null;
  const paid = mine.some(o => o.component === 'fare' && ['paid', 'settling'].includes(o.status) && !o.refunded);
  return { order, open: !order && paid && !!desk?.has_plan && desk.methods.includes('pix') && desk.methods.includes('tips') };
}
/** One tip for each ride; the same key and value find the same one. */
export const giveTip = async (leg: string, cents: number, key: string) => orderCheckout(await rideOrders.add(leg, 'tip', cents, 'pix', key));
export const openTip = orderCheckout;

/** Only the page of an invoice of the provider itself is opened. */
export const rideInvoice = (url: string | null, simulation: boolean) =>
  url && (simulation ? /^https:\/\/sandbox\.asaas\.com\/i\/[\w-]+$/ : /^https:\/\/www\.asaas\.com\/i\/[\w-]+$/).test(url) ? url : null;
