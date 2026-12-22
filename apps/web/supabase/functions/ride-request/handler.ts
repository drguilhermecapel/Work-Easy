import { errors, readJson, route, type RouteOptions } from '../_shared/http.ts';
import { measurePreparedRoute, type MeasureDeps } from '../_shared/ride-measure.ts';

export interface RequestPoint {
  lat: number;
  lng: number;
  label: string;
}
export interface Begun {
  route: string;
  origin: string;
  destination: string;
}
export type RideAnswer =
  /** The ride exists and looks for a driver. */
  | { status: 'requested'; ride_id: string }
  /** Nothing was accepted: the price is now above the one shown. The quote waits a few minutes for a new tap. */
  | { status: 'price_changed'; quote_id: string; total_cents: number }
  /** Somebody else has to agree or pays: the full screen takes over. */
  | { status: 'other_screen' };

/** The database functions of the chain, called with the session of the passenger: the rules stay in the database. */
export interface Rider {
  id: string;
  begin(key: string, origin: RequestPoint, destination: RequestPoint, notice: string | null): Promise<Begun>;
  choose(route: string, option: string): Promise<void>;
  /** The id of the quote. */
  quote(key: string, begun: Begun): Promise<string>;
  confirm(quote: string, expectedCents: number): Promise<{ status: string; ride_id?: string | null; total_cents?: number }>;
}
interface Deps extends MeasureDeps {
  cors: Pick<RouteOptions, 'siteUrl' | 'allowDevOrigins'>;
  rider(req: Request): Promise<Rider | null>;
}

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const point = (value: unknown): RequestPoint | null => {
  if (!value || typeof value !== 'object') return null;
  const { lat, lng, label } = value as Record<string, unknown>;
  if (typeof lat !== 'number' || typeof lng !== 'number' || typeof label !== 'string') return null;
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
  const name = label.trim();
  return name.length >= 3 && name.length <= 180 ? { lat, lng, label: name } : null;
};

/**
 * Plan CP-05: the whole request in one call. The key of the client goes through every link, and each link given the
 * same key finds what it did before: repeating the call after any failure ends in the same single ride. The price
 * sent is only the ceiling the person saw; distance, time and price are the server's.
 */
export function rideRequest(req: Request, deps: Deps): Promise<Response> {
  return route(req, { methods: ['POST'], ...deps.cors }, async () => {
    const rider = await deps.rider(req);
    if (!rider) throw errors.unauthorized();
    const body = ((await readJson(req, 2048)) ?? {}) as Record<string, unknown>;
    const { key, option, expected_cents: expected, notice } = body;
    const origin = point(body.origin);
    const destination = point(body.destination);
    if (typeof key !== 'string' || !UUID.test(key)) throw errors.invalidInput(['key']);
    if (!origin) throw errors.invalidInput(['origin']);
    if (!destination) throw errors.invalidInput(['destination']);
    if (typeof option !== 'string' || !/^[a-z0-9_-]{1,60}$/i.test(option)) throw errors.invalidInput(['option']);
    if (typeof expected !== 'number' || !Number.isInteger(expected) || expected <= 0 || expected > 10_000_000)
      throw errors.invalidInput(['expected_cents']);
    const begun = await rider.begin(key, origin, destination, typeof notice === 'string' ? notice.slice(0, 40) : null);
    await measurePreparedRoute(begun.route, rider.id, deps);
    await rider.choose(begun.route, option);
    const quote = await rider.quote(key, begun);
    const answer = await rider.confirm(quote, expected);
    let data: RideAnswer = { status: 'other_screen' };
    if (answer.status === 'requested' && answer.ride_id) data = { status: 'requested', ride_id: answer.ride_id };
    else if (answer.status === 'price_changed' && typeof answer.total_cents === 'number')
      data = { status: 'price_changed', quote_id: quote, total_cents: answer.total_cents };
    return { data };
  });
}
