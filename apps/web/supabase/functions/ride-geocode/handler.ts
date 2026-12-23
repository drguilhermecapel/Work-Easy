import { errors, HttpError, readJson, route, type RouteOptions } from '../_shared/http.ts';
import type { MapUsed } from '../_shared/ride-router.ts';
import {
  GEOCODER_DEFAULT_URL,
  GEOCODE_TEXT_MAX,
  GEOCODE_TEXT_MIN,
  cleanPlaceText,
  geoapifyPlaces,
  reversePlace,
  searchPlaces,
  validPoint,
  type GeocodePoint,
  type PlaceSuggestion,
  type ReportGeocodeFailure,
} from '../_shared/ride-geocoder.ts';

export type GeocodedPlace = PlaceSuggestion & {
  /** The served area the point is in, or null outside every area of the WorkEasy network. */
  area: string | null;
};
interface Deps {
  cors: Pick<RouteOptions, 'siteUrl' | 'allowDevOrigins'>;
  authenticate(req: Request): Promise<string | null>;
  /** Refuses (with the HttpError to answer) an account that may not search now: inactive, over the limit, or with no use for it. */
  gate(user: string): Promise<void>;
  /**
   * Plan CP-02, decision 18: a visitor's text search. Absent, a visitor is refused as before. Given the request,
   * answers 'ok', or 'capped' when the service reached its daily ceiling (no place is asked for then), or throws
   * the HttpError to answer: the guest switch off, over the anonymous limit, no use here.
   */
  publicGate?(req: Request): Promise<'ok' | 'capped'>;
  /** Plan CP-02, decision 18: whether a point may become a street name. Absent, as before (allowed). */
  reverseAllowed?(): Promise<boolean>;
  /** The served area of each point, in order. */
  areas(points: GeocodePoint[]): Promise<(string | null)[]>;
  geocoderBase?: string;
  geoapifyApiKey?: string;
  fetcher: typeof fetch;
  report?: ReportGeocodeFailure;
  used?: MapUsed;
}

async function counted<T>(used: MapUsed | undefined, provider: string, ask: () => Promise<T>): Promise<T> {
  let ok = false;
  try {
    const answer = await ask();
    ok = true;
    return answer;
  } finally {
    used?.(provider, 'geocode', ok);
  }
}

// A null result means the lookup failed. An array with a null element means the
// corresponding point is outside coverage, which is a valid result.
async function readAreas(deps: Deps, points: GeocodePoint[]) {
  if (!points.length) return [];
  try {
    const areas = await deps.areas(points);
    if (areas.length === points.length && areas.every(area => area === null || (typeof area === 'string' && area.trim())))
      return areas;
  } catch {
    // Never log an RPC error that could contain the submitted coordinates.
  }
  deps.report?.({ reason: 'areas' });
  return null;
}

/**
 * Address search for the ride request: `{ q, near? }` answers places matching the text anywhere in
 * the world, `{ point }` answers the address nearest to a point. An absent provider keeps legacy
 * clients on Photon. A new client explicitly opts in to Geoapify. `{ area_points }` only checks
 * WorkEasy's own coverage without contacting a geocoder. Queries and answers are not persisted.
 */
export function rideGeocode(req: Request, deps: Deps): Promise<Response> {
  return route(req, { methods: ['POST'], ...deps.cors }, async () => {
    const user = await deps.authenticate(req);
    if (!user && !deps.publicGate) throw errors.unauthorized();
    const body = await readJson(req, 1024);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw errors.invalidInput(['body']);
    const { q, near, point, area_points: points, provider } = body as Record<string, unknown>;
    if (provider !== undefined && provider !== 'geoapify') throw errors.invalidInput(['provider']);
    // A visitor may only search by text (plan CP-02): no coverage check and no point.
    if (!user && (points !== undefined || point !== undefined)) throw errors.unauthorized();
    if (points !== undefined) {
      if (q !== undefined || near !== undefined || point !== undefined ||
          !Array.isArray(points) || points.length < 1 || points.length > 2 || !points.every(validPoint))
        throw errors.invalidInput(['area_points']);
      await deps.gate(user!);
      const areas = await readAreas(deps, points.map(({ lat, lng }) => ({ lat, lng })));
      if (!areas) throw new HttpError(503, 'upstream_error', 'Não foi possível consultar as regiões atendidas.');
      return { data: { areas } };
    }
    let input: { q: string; near: GeocodePoint | null } | { point: GeocodePoint };
    if (point !== undefined) {
      if (q !== undefined || near !== undefined || !validPoint(point)) throw errors.invalidInput(['point']);
      input = { point };
    } else {
      if (typeof q !== 'string') throw errors.invalidInput(['q']);
      const length = Array.from(cleanPlaceText(q, GEOCODE_TEXT_MAX + 1)).length;
      if (length < GEOCODE_TEXT_MIN || length > GEOCODE_TEXT_MAX) throw errors.invalidInput(['q']);
      if (near !== undefined && near !== null && !validPoint(near)) throw errors.invalidInput(['near']);
      input = { q, near: near ?? null };
    }
    if (user) await deps.gate(user);
    else if ((await deps.publicGate!(req)) === 'capped') return { data: { places: [], capped: true } };
    if ('point' in input && deps.reverseAllowed && !(await deps.reverseAllowed()))
      throw errors.conflict('ride_feature_disabled', 'A busca de endereços não está disponível agora.');
    const base = deps.geocoderBase || GEOCODER_DEFAULT_URL;
    let places: PlaceSuggestion[];
    if (provider === 'geoapify') {
      const ask = () => geoapifyPlaces(deps.geoapifyApiKey, input, deps.fetcher, deps.report);
      // Without the key nothing is asked of the provider
      places = await (deps.geoapifyApiKey ? counted(deps.used, 'geoapify', ask) : ask());
    } else if ('point' in input) {
      const found = await counted(deps.used, 'photon', () => reversePlace(base, input.point, deps.fetcher, deps.report));
      places = found ? [found] : [];
    } else places = await counted(deps.used, 'photon', () => searchPlaces(base, input.q, input.near, deps.fetcher, deps.report));
    const areas = await readAreas(deps, places.map(({ lat, lng }) => ({ lat, lng })));
    const list: GeocodedPlace[] = places.map((place, index) => ({ ...place, area: areas?.[index] ?? null }));
    return { data: { places: list } };
  });
}
