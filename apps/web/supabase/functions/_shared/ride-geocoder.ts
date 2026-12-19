import { errors, HttpError } from './http.ts';

// A request contacts only the provider disclosed by its client. Never forward account
// identifiers, session headers or the person's IP, and never log an outbound URL.

export interface PlaceSuggestion {
  /** What the person reads and what goes in a ride link: street and number, or the name of the place. */
  label: string;
  /** Where it is: district, city, state and country that the geocoder knows, in this order. */
  context: string;
  lat: number;
  lng: number;
  osm_type: string;
  osm_id: number;
  source?: 'geoapify';
  approximate?: boolean;
}
export interface GeocodePoint {
  lat: number;
  lng: number;
}

/** Only fixed categories and the upstream status may leave this module for logging.
 * Fetch errors and response bodies can contain the entire search URL. */
export type GeocodeFailure = { provider?: 'geoapify' } & (
  | { reason: 'configuration' | 'timeout' | 'network' | 'invalid_json' | 'invalid_response' | 'areas' }
  | { reason: 'http'; status: number });
export type ReportGeocodeFailure = (failure: GeocodeFailure) => void;

export const GEOCODER_DEFAULT_URL = 'https://photon.komoot.io';
export const GEOCODE_TEXT_MIN = 3;
export const GEOCODE_TEXT_MAX = 120;
export const GEOCODE_LIMIT = 8;
// Public-service searches observed above five seconds need bounded headroom.
// No automatic retry increases traffic to the demonstration service.
export const GEOCODE_TIMEOUT_MS = 10000;
const LABEL_MAX = 120;
const CONTEXT_MAX = 160;
const UNAVAILABLE = 'A busca de endereços está indisponível. Informe as coordenadas ou use a sua posição.';

// Removing control characters is the purpose of this expression.
// deno-lint-ignore no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g;

/** Text without control characters, with single spaces, trimmed and capped; '' when nothing is left. */
export function cleanPlaceText(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  const text = value.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
  return Array.from(text).slice(0, max).join('').trim();
}

export function validPoint(value: unknown): value is GeocodePoint {
  if (!value || typeof value !== 'object') return false;
  const { lat, lng } = value as Record<string, unknown>;
  return (
    typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) &&
    Math.abs(lat) <= 90 && Math.abs(lng) <= 180
  );
}

const OSM_TYPES: Record<string, string> = { N: 'node', W: 'way', R: 'relation' };

function geoapifyMetadata(p: Record<string, unknown>, hasNumber: boolean, named: boolean) {
  const raw = (p.datasource as { raw?: Record<string, unknown> } | null)?.raw;
  const osmType = cleanPlaceText(raw?.osm_type ?? p.osm_type, 12).toUpperCase();
  const osmId = raw?.osm_id ?? p.osm_id;
  const id = typeof osmId === 'string' && /^\d+$/.test(osmId) ? Number(osmId) : osmId;
  const type = cleanPlaceText(p.result_type, 24);
  // A street centroid must be confirmed on the map. A named POI can be
  // specific even without a street number.
  const specific = (named && (type === 'amenity' || type === 'building')) ||
    (hasNumber && (!type || type === 'building' || type === 'housenumber' || type === 'amenity'));
  return {
    source: 'geoapify' as const,
    approximate: !specific,
    osm_type: ['NODE', 'WAY', 'RELATION'].includes(osmType) ? osmType.toLowerCase() : OSM_TYPES[osmType] ?? 'unknown',
    osm_id: typeof id === 'number' && Number.isSafeInteger(id) && id > 0 ? id : 0,
  };
}

function suggestion(feature: unknown, provider: 'photon' | 'geoapify'): PlaceSuggestion | null {
  if (!feature || typeof feature !== 'object') return null;
  const { geometry, properties } = feature as { geometry?: unknown; properties?: unknown };
  const coordinates = (geometry as { coordinates?: unknown } | null | undefined)?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  // GeoJSON order: longitude, latitude
  const point = { lat: coordinates[1], lng: coordinates[0] };
  if (!validPoint(point) || !properties || typeof properties !== 'object') return null;
  const p = properties as Record<string, unknown>;
  const text = (key: string) => cleanPlaceText(p[key], LABEL_MAX);
  const geoapify = provider === 'geoapify';
  const street = text('street');
  const number = geoapify && typeof p.housenumber === 'number' && Number.isSafeInteger(p.housenumber)
    ? String(p.housenumber) : text('housenumber');
  const name = text('name');
  const address = street ? (number ? `${street}, ${number}` : street) : '';
  // A named place reads as its name and its street; an address reads as street and number.
  const named = !!name && name !== street && name !== address;
  const head = named && address ? `${name} · ${address}` : address || name;
  const places = (geoapify ? ['suburb', 'district', 'city', 'county', 'state', 'country']
    : ['district', 'city', 'county', 'state', 'country']).map(text);
  const fallback = geoapify ? text('address_line1') || text('formatted') : '';
  const label = cleanPlaceText(head || fallback || places.find(Boolean), LABEL_MAX);
  if (!label) return null;
  const region = places.filter((part, index) => part && part !== label && places.indexOf(part) === index).join(', ');
  const context = cleanPlaceText(region || (geoapify ? text('address_line2') : ''), CONTEXT_MAX);
  const id = p.osm_id;
  return {
    label,
    context,
    lat: Number(point.lat.toFixed(6)),
    lng: Number(point.lng.toFixed(6)),
    ...(geoapify ? geoapifyMetadata(p, !!number, named) : {
      osm_type: OSM_TYPES[String(p.osm_type)] ?? 'node',
      osm_id: typeof id === 'number' && Number.isSafeInteger(id) ? id : 0,
    }),
  };
}

// Fetch can throw a DOMException or an error from another JavaScript realm.
function transportFailure(signal: AbortSignal, error: unknown): GeocodeFailure {
  const name = error && typeof error === 'object' && 'name' in error ? error.name : undefined;
  if (signal.aborted || name === 'TimeoutError') return { reason: 'timeout' };
  return { reason: name === 'SyntaxError' ? 'invalid_json' : 'network' };
}

function photon(
  base: string,
  path: '/api' | '/reverse',
  query: Record<string, string>,
  fetcher: typeof fetch,
  report?: ReportGeocodeFailure,
): Promise<PlaceSuggestion[]> {
  const unavailable = (failure: GeocodeFailure) => {
    report?.(failure);
    return errors.upstream(UNAVAILABLE);
  };
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw unavailable({ reason: 'configuration' });
  }
  if (url.protocol !== 'https:' || url.username || url.password) throw unavailable({ reason: 'configuration' });
  // Use Photon's documented route directly. A configured endpoint ending in /api/
  // must not turn into /api/api/ or rely on a redirect to reach the endpoint.
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/api$/, '') + path;
  url.search = new URLSearchParams(query).toString();
  url.hash = '';
  return fetchPlaces(url, 'photon', fetcher, unavailable);
}

/** Geoapify is an explicit opt-in. Neither the client nor GEOCODER_URL can
 * redirect a credential or change the destination of a query. */
export function geoapifyPlaces(
  apiKey: string | undefined,
  input: { q: string; near: GeocodePoint | null } | { point: GeocodePoint },
  fetcher: typeof fetch,
  report?: ReportGeocodeFailure,
): Promise<PlaceSuggestion[]> {
  const unavailable = (failure: GeocodeFailure) => {
    report?.({ provider: 'geoapify', ...failure });
    if (failure.reason === 'http' && failure.status === 429)
      return new HttpError(429, 'provider_rate_limited', 'O serviço de endereços atingiu o limite de buscas. Tente mais tarde.');
    if (failure.reason === 'timeout' || (failure.reason === 'http' && [408, 504].includes(failure.status)))
      return new HttpError(504, 'provider_timeout', 'O serviço de endereços demorou para responder.');
    return new HttpError(503, 'provider_unavailable', 'O serviço de endereços está indisponível agora.');
  };
  const key = apiKey?.trim();
  if (!key) throw unavailable({ reason: 'configuration' });
  const reverse = 'point' in input;
  const url = new URL(reverse ? 'https://api.geoapify.com/v1/geocode/reverse' : 'https://api.geoapify.com/v1/geocode/search');
  const params = url.searchParams;
  params.set('lang', 'pt');
  params.set('format', 'geojson');
  params.set('limit', reverse ? '1' : String(GEOCODE_LIMIT));
  if (reverse) {
    params.set('lat', input.point.lat.toFixed(6));
    params.set('lon', input.point.lng.toFixed(6));
  } else {
    const { q, near } = input;
    params.set('text', cleanPlaceText(q, GEOCODE_TEXT_MAX));
    params.set('bias', near ? 'proximity:' + near.lng.toFixed(2) + ',' + near.lat.toFixed(2) : 'countrycode:br');
  }
  params.set('apiKey', key);
  return fetchPlaces(url, 'geoapify', fetcher, unavailable);
}

async function fetchPlaces(
  url: URL,
  provider: 'photon' | 'geoapify',
  fetcher: typeof fetch,
  unavailable: (failure: GeocodeFailure) => HttpError,
): Promise<PlaceSuggestion[]> {
  const signal = AbortSignal.timeout(GEOCODE_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetcher(url, {
      signal,
      redirect: 'error',
      // Names the application, as public OpenStreetMap services ask; nothing about the person.
      headers: { Accept: 'application/json', 'User-Agent': 'WorkEasy-ride-geocode/1.0' },
    });
  } catch (error) {
    throw unavailable(transportFailure(signal, error));
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw unavailable({ reason: 'http', status: response.status });
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    throw unavailable(transportFailure(signal, error));
  }
  const features = (body as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) throw unavailable({ reason: 'invalid_response' });
  const seen = new Set<string>();
  const limit = url.searchParams.get('limit') === '1' ? 1 : GEOCODE_LIMIT;
  const list: PlaceSuggestion[] = [];
  for (const feature of features.slice(0, 20)) {
    const place = suggestion(feature, provider);
    if (!place) continue;
    // The same address often comes as several map objects: one line per label, context and spot.
    const key = `${place.label}|${place.context}|${place.lat.toFixed(3)}|${place.lng.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(place);
    if (list.length === limit) break;
  }
  return list;
}

/** Places matching `text` anywhere in the world, nearest to `near` first when it is given. */
export function searchPlaces(base: string, text: string, near: GeocodePoint | null, fetcher: typeof fetch, report?: ReportGeocodeFailure): Promise<PlaceSuggestion[]> {
  const q = cleanPlaceText(text, GEOCODE_TEXT_MAX);
  if (Array.from(q).length < GEOCODE_TEXT_MIN) throw errors.invalidInput(['q']);
  const query: Record<string, string> = { q, limit: String(GEOCODE_LIMIT + 4) };
  if (near) {
    // Two decimals (about 1 km) are enough to rank by proximity and do not give the exact spot.
    query.lat = near.lat.toFixed(2);
    query.lon = near.lng.toFixed(2);
  }
  return photon(base, '/api', query, fetcher, report);
}

/** The address nearest to a point, or null when the geocoder knows none there. */
export async function reversePlace(base: string, point: GeocodePoint, fetcher: typeof fetch, report?: ReportGeocodeFailure): Promise<PlaceSuggestion | null> {
  if (!validPoint(point)) throw errors.invalidInput(['point']);
  const found = await photon(base, '/reverse', { lat: point.lat.toFixed(6), lon: point.lng.toFixed(6), limit: '1' }, fetcher, report);
  return found[0] ?? null;
}
