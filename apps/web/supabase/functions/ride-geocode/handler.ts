import { errors, readJson, route, type RouteOptions } from '../_shared/http.ts';
import {
  GEOCODER_DEFAULT_URL,
  GEOCODE_TEXT_MAX,
  GEOCODE_TEXT_MIN,
  cleanPlaceText,
  reversePlace,
  searchPlaces,
  validPoint,
  type GeocodePoint,
  type PlaceSuggestion,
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
  /** The served area of each point, in order. A failure here only leaves the places without an area. */
  areas(points: GeocodePoint[]): Promise<(string | null)[]>;
  geocoderBase?: string;
  fetcher: typeof fetch;
}

/**
 * Address search for the ride request: `{ q, near? }` answers places matching the text anywhere in
 * the world, `{ point }` answers the address nearest to a point. The geocoder is asked from here,
 * so account and session headers are not forwarded to Photon. The query itself may identify a
 * person or a place. This function does not persist the query or the response in database tables.
 */
export function rideGeocode(req: Request, deps: Deps): Promise<Response> {
  return route(req, { methods: ['POST'], ...deps.cors }, async () => {
    const user = await deps.authenticate(req);
    if (!user) throw errors.unauthorized();
    const body = await readJson(req, 1024);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw errors.invalidInput(['body']);
    const { q, near, point } = body as Record<string, unknown>;
    const reverse = point !== undefined;
    if (reverse ? q !== undefined || near !== undefined || !validPoint(point) : typeof q !== 'string')
      throw errors.invalidInput([reverse ? 'point' : 'q']);
    if (!reverse) {
      const length = Array.from(cleanPlaceText(q, GEOCODE_TEXT_MAX + 1)).length;
      if (length < GEOCODE_TEXT_MIN || length > GEOCODE_TEXT_MAX) throw errors.invalidInput(['q']);
      if (near !== undefined && near !== null && !validPoint(near)) throw errors.invalidInput(['near']);
    }
    await deps.gate(user);
    const base = deps.geocoderBase || GEOCODER_DEFAULT_URL;
    let places: PlaceSuggestion[];
    if (reverse) {
      const found = await reversePlace(base, point as GeocodePoint, deps.fetcher);
      places = found ? [found] : [];
    } else places = await searchPlaces(base, q as string, validPoint(near) ? near : null, deps.fetcher);
    let areas: (string | null)[] = [];
    if (places.length) {
      try {
        areas = await deps.areas(places.map(({ lat, lng }) => ({ lat, lng })));
      } catch {
        areas = [];
      }
    }
    const list: GeocodedPlace[] = places.map((place, index) => {
      const area = areas[index];
      return { ...place, area: typeof area === 'string' && area ? area : null };
    });
    return { data: { places: list } };
  });
}
