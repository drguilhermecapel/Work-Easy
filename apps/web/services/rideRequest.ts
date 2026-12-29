import { avisoCorrida } from '../copy/corrida/tela';
import { busca } from '../copy/endereco/busca';
import { toAppError } from '../lib/errors';
import { db, invokeFunction, unwrapMaybe } from './client';

export interface RideRequestPoint {
  lat: number;
  lng: number;
  label: string;
}
export type RideRequestAnswer =
  | { status: 'requested'; ride_id: string }
  /** Nothing was accepted: the price is now above the one shown. */
  | { status: 'price_changed'; quote_id: string; total_cents: number }
  /** Somebody else has to agree or pays: only the full screen handles it. */
  | { status: 'other_screen' };

// The answer was lost, so the ride may exist: the next call repeats the same key and finds it.
const LOST = ['network', 'timeout', 'server_error', 'function_unavailable', 'unknown'];
export const answerLost = (error: unknown) => LOST.includes(toAppError(error).code);

// Up to two routers of 8 s each, and the database around them
const REQUEST_TIMEOUT_MS = 30000;
/** The driver reads this name: "Minha posição" would be their own (O35). */
export const forDriver = (label: string) => ([busca.minhaPosicao, busca.pontoNoMapa] as string[]).includes(label) ? busca.pontoMarcado : label;
// eslint-disable-next-line no-control-regex
const named = ({ lat, lng, label }: RideRequestPoint) => ({ lat, lng, label: forDriver(label.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim()).slice(0, 180) });

/**
 * Asks for the ride in one call (plan CP-05). The same `key` never makes a second ride, so a lost answer is solved by
 * asking again. `expectedCents` is only the most the person accepts to pay: the price is the server's.
 */
export const requestRide = (input: {
  key: string; origin: RideRequestPoint; destination: RideRequestPoint; option: string; expectedCents: number;
  /** The person read the notice of the first ride and agreed with this tap. */
  agreed: boolean;
}) => invokeFunction<RideRequestAnswer>('ride-request', {
  key: input.key,
  origin: named(input.origin),
  destination: named(input.destination),
  option: input.option,
  expected_cents: input.expectedCents,
  notice: input.agreed ? avisoCorrida.versao : null,
}, REQUEST_TIMEOUT_MS);

/** Whether the notice of the first ride still has to be shown to this person. */
export const rideNoticePending = async (userId: string): Promise<boolean> => {
  const latest = unwrapMaybe<{ granted: boolean }>(await db().from('consents').select('granted')
    .eq('user_id', userId).eq('purpose', 'ride_notice').eq('version', avisoCorrida.versao)
    .order('at', { ascending: false }).limit(1).maybeSingle());
  return latest?.granted !== true;
};
