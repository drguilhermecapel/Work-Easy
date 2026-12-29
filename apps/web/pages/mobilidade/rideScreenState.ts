import type { RideDashboard } from '../../services/rides';
import { arrivingLeg, searchingLeg } from '../../services/rideSearch';
import { activeStages } from './rideLabels';

/**
 * What the single ride screen shows (plan CP-01), decided only from what the server said.
 * - `visitante`: no account yet; the points can be chosen before signing in.
 * - `demo`: no backend; the local demonstration.
 * - `buscando`: an immediate ride of the passenger still looks for a driver (plan CP-06).
 * - `a_caminho`: a driver took such a ride and is on the way to the pickup (plan CP-07).
 * - `em_viagem`: a ride of the passenger is under way; the current screen follows it.
 * - `pagar`: the last ride of the passenger has an open Pix; nothing else is asked for before it (plan CP-10).
 * - `com_rede`: the WorkEasy network takes requests; the price shows by itself (plan CP-04).
 * - `com_pedido`: a price already asked for waits for the passenger's answer: asked here when it is only theirs (`ownQuote`), else on the current screen.
 * - `sem_rede`: nothing to request here yet.
 */
export type RideScreenState = 'visitante' | 'demo' | 'buscando' | 'a_caminho' | 'em_viagem' | 'pagar' | 'com_rede' | 'com_pedido' | 'sem_rede';

export type RideScreenDashboard = Pick<RideDashboard, 'enabled' | 'quote_enabled' | 'rides'> & Partial<Pick<RideDashboard, 'quotes' | 'unpaid_leg'>>;

const waits = (quote: RideDashboard['quotes'][number], now: number) => !quote.booking_id && quote.status === 'awaiting_consent' && Date.parse(quote.expires_at) > now;

/** Later than this, the ride is for another hour: the full page has the day and its rules. */
const SOON_MS = 30 * 60_000;

export const waitsForMe = (quote: RideDashboard['quotes'][number], now = Date.now()) => waits(quote, now) && quote.required_from_me && !quote.accepted_by_me;

/** The price that only waits for this person, one trip for now, that they pay themselves and with nothing added: the simple screen asks (O35). Any other goes to the full page. */
export const ownQuote = (quotes: RideDashboard['quotes'] | undefined, now = Date.now()) => (quotes ?? []).find(quote => waitsForMe(quote, now) &&
  quote.legs.length === 1 && quote.legs[0].payer === 'passenger' && !quote.legs[0].replaces && !quote.legs[0].block && !quote.legs[0].intercity &&
  !quote.legs[0].extras_cents && !(quote.legs[0].pickup_at && Date.parse(quote.legs[0].pickup_at) - now > SOON_MS) && !quote.funding && typeof quote.total_cents === 'number');

export function rideScreenState(input: { guest: boolean; offlineDemo: boolean; userId: string; dashboard?: RideScreenDashboard | null; now?: number; endedLeg?: string; paidLeg?: string }): RideScreenState | null {
  if (input.offlineDemo) return 'demo';
  if (input.guest) return 'visitante';
  const d = input.dashboard;
  if (!d) return null;
  // A search that this screen just ended still shows in the last read.
  const rides = (d.rides ?? []).filter(ride => !input.endedLeg || !ride.legs.some(leg => leg.id === input.endedLeg));
  if (searchingLeg(rides, input.userId)) return 'buscando';
  if (arrivingLeg(rides, input.userId)) return 'a_caminho';
  const riding = rides.some(ride => ride.passenger_id === input.userId &&
    ride.legs.some(leg => activeStages.includes(leg.status)));
  if (riding) return 'em_viagem';
  // Paid on this screen, while the last read still says otherwise
  if (d.unpaid_leg && d.unpaid_leg !== input.paidLeg) return 'pagar';
  if (d.enabled && d.quote_enabled) {
    const now = input.now ?? Date.now();
    const waiting = (d.quotes ?? []).some(quote => waits(quote, now));
    return waiting ? 'com_pedido' : 'com_rede';
  }
  return 'sem_rede';
}
