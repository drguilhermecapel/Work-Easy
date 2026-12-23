import { errors, readJson, route, type RouteOptions } from '../_shared/http.ts';
import type { Coordinate, Geometry, RouteMeasurement } from '../_shared/ride-osrm.ts';
import { type MapUsed, measureWithRouters, type RideRouter } from '../_shared/ride-router.ts';

export interface EstimatePoint {
  lat: number;
  lng: number;
}
export interface EstimateOption {
  code: string;
  label: string;
  fare_cents: number;
  available: boolean;
  approach_minutes: number | null;
  duration_minutes: number | null;
}
/** Who asks: a signed-in person, or a visitor known only by the salted digest of the day. */
export type Asker = { user: string } | { key: string };
export type Gate = { network: false } | { network: true; origin: string; destination: string };
export type RideEstimate =
  | { network: false }
  | {
      network: true;
      route: { meters: number; minutes: number; geometry: Geometry };
      /** In the order of the market, unavailable ones included. */
      options: EstimateOption[];
      currency: string;
      market: string;
    };

interface Deps {
  cors: Pick<RouteOptions, 'siteUrl' | 'allowDevOrigins'>;
  authenticate(req: Request): Promise<string | null>;
  /** The digest of a visitor, or null when none can be made. */
  visitorKey(req: Request): Promise<string | null>;
  /** Network, areas and daily limit. Throws the HttpError to answer when the asker is refused. */
  gate(asker: Asker, origin: EstimatePoint, destination: EstimatePoint): Promise<Gate>;
  options(
    asker: Asker,
    areas: { origin: string; destination: string },
    measured: Pick<RouteMeasurement, 'meters' | 'minutes'>,
    /** Where the drivers near are looked for, in a market with dispatch by position (plan DM-03). */
    origin: EstimatePoint,
  ): Promise<{ options: EstimateOption[]; currency: string; market: string }>;
  routers: RideRouter[];
  fetcher: typeof fetch;
  used?: MapUsed;
}

const point = (value: unknown): EstimatePoint | null => {
  if (!value || typeof value !== 'object') return null;
  const { lat, lng } = value as Record<string, unknown>;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
};

/**
 * Plan CP-04: two points in; route, price and arrival out. Nothing about the trip is stored. The router is
 * called only after the database says the WorkEasy network serves both points: with the network off, outside
 * the areas or without a router configured, the answer is `{ network: false }` and no provider is reached.
 */
export function rideEstimate(req: Request, deps: Deps): Promise<Response> {
  return route(req, { methods: ['POST'], ...deps.cors }, async () => {
    const user = await deps.authenticate(req);
    const key = user ? null : await deps.visitorKey(req);
    if (!user && !key) throw errors.unauthorized();
    const body = (await readJson(req, 512)) as Record<string, unknown> | null;
    const origin = point(body?.origin);
    const destination = point(body?.destination);
    if (!origin) throw errors.invalidInput(['origin']);
    if (!destination) throw errors.invalidInput(['destination']);
    const none: RideEstimate = { network: false };
    if (deps.routers.length === 0) return { data: none };
    const asker: Asker = user ? { user } : { key: key! };
    const served = await deps.gate(asker, origin, destination);
    if (!served.network) return { data: none };
    const line: Coordinate[] = [
      [origin.lng, origin.lat],
      [destination.lng, destination.lat],
    ];
    const { meters, minutes, geometry } = await measureWithRouters(deps.routers, line, deps.fetcher, deps.used);
    const priced = await deps.options(asker, { origin: served.origin, destination: served.destination }, { meters, minutes }, origin);
    const estimate: RideEstimate = { network: true, route: { meters, minutes, geometry }, ...priced };
    return { data: estimate };
  });
}
