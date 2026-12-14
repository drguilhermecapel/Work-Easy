import { errors } from './http.ts';

// Address search of the ride request, by a Photon server (OpenStreetMap data, © OpenStreetMap
// contributors, ODbL). The query can contain identifying text or coordinates. Account identifiers,
// session headers and the person's IP are not forwarded. Photon sees the server's IP.
//
// The answer of Photon is read defensively: every field is optional there, so anything that is
// not a finite coordinate with a usable name is dropped, and what is kept is cleaned and capped.

export interface PlaceSuggestion {
  /** What the person reads and what goes in a ride link: street and number, or the name of the place. */
  label: string;
  /** Where it is: district, city, state and country that the geocoder knows, in this order. */
  context: string;
  lat: number;
  lng: number;
  osm_type: string;
  osm_id: number;
}
export interface GeocodePoint {
  lat: number;
  lng: number;
}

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

function suggestion(feature: unknown): PlaceSuggestion | null {
  if (!feature || typeof feature !== 'object') return null;
  const { geometry, properties } = feature as { geometry?: unknown; properties?: unknown };
  const coordinates = (geometry as { coordinates?: unknown } | null | undefined)?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  // GeoJSON order: longitude, latitude
  const point = { lat: coordinates[1], lng: coordinates[0] };
  if (!validPoint(point) || !properties || typeof properties !== 'object') return null;
  const p = properties as Record<string, unknown>;
  const text = (key: string) => cleanPlaceText(p[key], LABEL_MAX);
  const street = text('street');
  const number = text('housenumber');
  const name = text('name');
  const address = street ? (number ? `${street}, ${number}` : street) : '';
  // A named place reads as its name and its street; an address reads as street and number.
  const head = name && address && name !== street ? `${name} · ${address}` : name || address;
  const places = ['district', 'city', 'county', 'state', 'country'].map(text);
  const label = cleanPlaceText(head || places.find(Boolean), LABEL_MAX);
  if (!label) return null;
  const context = cleanPlaceText(
    places.filter((part, index) => part && part !== label && places.indexOf(part) === index).join(', '),
    CONTEXT_MAX,
  );
  const id = p.osm_id;
  return {
    label,
    context,
    lat: Number(point.lat.toFixed(6)),
    lng: Number(point.lng.toFixed(6)),
    osm_type: OSM_TYPES[String(p.osm_type)] ?? 'node',
    osm_id: typeof id === 'number' && Number.isSafeInteger(id) ? id : 0,
  };
}

async function ask(base: string, path: string, query: Record<string, string>, fetcher: typeof fetch): Promise<PlaceSuggestion[]> {
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw errors.upstream(UNAVAILABLE);
  }
  if (url.protocol !== 'https:' || url.username || url.password) throw errors.upstream(UNAVAILABLE);
  url.pathname = url.pathname.replace(/\/$/, '') + path;
  url.search = new URLSearchParams(query).toString();
  let response: Response;
  try {
    response = await fetcher(url, {
      signal: AbortSignal.timeout(GEOCODE_TIMEOUT_MS),
      redirect: 'error',
      // Names the application, as public OpenStreetMap services ask; nothing about the person.
      headers: { Accept: 'application/json', 'User-Agent': 'WorkEasy-ride-geocode/1.0' },
    });
  } catch {
    throw errors.upstream(UNAVAILABLE);
  }
  if (!response.ok) throw errors.upstream(UNAVAILABLE);
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw errors.upstream(UNAVAILABLE);
  }
  const features = (body as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) throw errors.upstream(UNAVAILABLE);
  const seen = new Set<string>();
  const list: PlaceSuggestion[] = [];
  for (const feature of features.slice(0, 20)) {
    const place = suggestion(feature);
    if (!place) continue;
    // The same address often comes as several map objects: one line per label, context and spot.
    const key = `${place.label}|${place.context}|${place.lat.toFixed(3)}|${place.lng.toFixed(3)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    list.push(place);
    if (list.length === GEOCODE_LIMIT) break;
  }
  return list;
}

/** Places matching `text` anywhere in the world, nearest to `near` first when it is given. */
export function searchPlaces(base: string, text: string, near: GeocodePoint | null, fetcher: typeof fetch): Promise<PlaceSuggestion[]> {
  const q = cleanPlaceText(text, GEOCODE_TEXT_MAX);
  if (Array.from(q).length < GEOCODE_TEXT_MIN) throw errors.invalidInput(['q']);
  const query: Record<string, string> = { q, limit: String(GEOCODE_LIMIT + 4) };
  if (near) {
    // Two decimals (about 1 km) are enough to rank by proximity and do not give the exact spot.
    query.lat = near.lat.toFixed(2);
    query.lon = near.lng.toFixed(2);
  }
  return ask(base, '/api/', query, fetcher);
}

/** The address nearest to a point, or null when the geocoder knows none there. */
export async function reversePlace(base: string, point: GeocodePoint, fetcher: typeof fetch): Promise<PlaceSuggestion | null> {
  if (!validPoint(point)) throw errors.invalidInput(['point']);
  const found = await ask(base, '/reverse', { lat: point.lat.toFixed(6), lon: point.lng.toFixed(6), limit: '1' }, fetcher);
  return found[0] ?? null;
}
