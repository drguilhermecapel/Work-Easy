import { errors, HttpError } from './http.ts';
import { measureRideRoad, type Coordinate, type Geometry, type RouteMeasurement } from './ride-osrm.ts';

// Road routers behind one interface (plan EN-02). The hosted router (openrouteservice, free tier, key in
// ORS_API_KEY) comes first; the operator's OSRM (OSRM_URL) is the reserve. A router that is down or refuses
// passes the turn to the next one; "no road between these points" is an answer, not an outage, and stops.
// The matrix (plan DM-07) answers how long several drivers take to one pickup, in one call.

/** Seconds and meters from one origin; null when there is no way by road. */
export type Reach = { seconds: number; meters: number } | null;
/** Counts one question to a map provider. It must never throw nor delay the answer. */
export type MapUsed = (provider: string, kind: 'route' | 'matrix' | 'geocode', ok: boolean) => void;

export interface RideRouter {
  /** Short name for logs and the measurement reference. */
  readonly name: string;
  measure(coordinates: Coordinate[], fetcher: typeof fetch): Promise<RouteMeasurement>;
  /** One entry per origin, in the same order. */
  matrix(origins: Coordinate[], destination: Coordinate, fetcher: typeof fetch): Promise<Reach[]>;
}

const MATRIX_MAX = 8;
/** The person is waiting for the ride: past this, the straight line decides. */
const MATRIX_TIMEOUT_MS = 2000;
const matrixFailed = () => errors.upstream('Não foi possível comparar os caminhos.');

function matrixPoints(origins: Coordinate[], destination: Coordinate): Coordinate[] {
  const points = [...origins, destination];
  if (origins.length < 1 || origins.length > MATRIX_MAX || !points.every(isCoordinate)) throw errors.invalidInput(['coordinates']);
  return points;
}

async function askMatrix(url: URL, init: RequestInit, fetcher: typeof fetch) {
  try {
    const response = await fetcher(url, { ...init, signal: AbortSignal.timeout(MATRIX_TIMEOUT_MS), redirect: 'error' });
    if (response.ok) return await response.json();
  } catch {
    // Said below, without the address asked for
  }
  throw matrixFailed();
}

/** Reads the two tables of a matrix with one destination; anything out of shape refuses the whole answer. */
function reaches(durations: unknown, distances: unknown, count: number): Reach[] {
  const column = (table: unknown, most: number) => {
    if (!Array.isArray(table) || table.length !== count) throw matrixFailed();
    return table.map((row): number | null => {
      const value = Array.isArray(row) && row.length === 1 ? row[0] : undefined;
      if (value === null) return null;
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > most) throw matrixFailed();
      return Math.round(value);
    });
  };
  const seconds = column(durations, 14400);
  const meters = column(distances, 100000);
  return seconds.map((value, i) => {
    const far = meters[i];
    return value === null || far === null ? null : { seconds: value, meters: far };
  });
}

export const osrmRouter = (base: string): RideRouter => ({
  name: 'osrm',
  measure: (coordinates, fetcher) => measureRideRoad(base, coordinates, fetcher),
  async matrix(origins, destination, fetcher) {
    const points = matrixPoints(origins, destination);
    const url = new URL(base);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw matrixFailed();
    url.pathname = url.pathname.replace(/\/$/, '') + '/table/v1/driving/' + points.map((p) => p.map((n) => n.toFixed(6)).join(',')).join(';');
    url.search = new URLSearchParams({
      sources: origins.map((_, i) => i).join(';'),
      destinations: String(origins.length),
      annotations: 'duration,distance',
    }).toString();
    const result = await askMatrix(url, {}, fetcher);
    if (result?.code !== 'Ok') throw matrixFailed();
    return reaches(result.durations, result.distances, origins.length);
  },
});

const ORS_BASE = 'https://api.openrouteservice.org';

const isCoordinate = (value: unknown): value is Coordinate =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every(Number.isFinite) &&
  Math.abs(value[0] as number) <= 180 &&
  Math.abs(value[1] as number) <= 90;

/** openrouteservice directions (car), GeoJSON answer. Same limits as the OSRM measurement. */
export const openRouteServiceRouter = (apiKey: string, base = ORS_BASE): RideRouter => ({
  name: 'openrouteservice',
  async measure(coordinates, fetcher) {
    if (coordinates.length < 2 || coordinates.length > 7 || !coordinates.every(isCoordinate))
      throw errors.invalidInput(['coordinates']);
    const url = new URL(base);
    if (url.protocol !== 'https:' || url.username || url.password) throw errors.upstream('Roteador indisponível.');
    url.pathname = url.pathname.replace(/\/$/, '') + '/v2/directions/driving-car/geojson';
    let response: Response;
    try {
      response = await fetcher(url, {
        method: 'POST',
        headers: { Authorization: apiKey, 'Content-Type': 'application/json', Accept: 'application/geo+json' },
        body: JSON.stringify({
          coordinates: coordinates.map(([lng, lat]) => [Number(lng.toFixed(6)), Number(lat.toFixed(6))]),
          radiuses: coordinates.map(() => 100),
          instructions: false,
        }),
        signal: AbortSignal.timeout(8000),
        redirect: 'error',
      });
    } catch {
      throw errors.upstream('O roteador está indisponível. A medição assistida continua disponível.');
    }
    // openrouteservice answers 404 with its own code when a point has no road within the radius
    if (response.status === 404) throw errors.conflict('route_unavailable', 'Trajeto sem cobertura. Solicite medição assistida.');
    if (!response.ok) throw errors.upstream('Não foi possível medir o percurso por vias.');
    const result = await response.json();
    const feature = result?.features?.[0];
    const summary = feature?.properties?.summary;
    const geometry = feature?.geometry as Geometry | undefined;
    if (
      !summary ||
      !Number.isFinite(summary.distance) ||
      !Number.isFinite(summary.duration) ||
      summary.distance <= 0 ||
      summary.distance > 100000 ||
      summary.duration <= 0 ||
      summary.duration > 14400 ||
      geometry?.type !== 'LineString' ||
      !Array.isArray(geometry.coordinates) ||
      geometry.coordinates.length < 2 ||
      geometry.coordinates.length > 12000 ||
      !geometry.coordinates.every(isCoordinate)
    )
      throw errors.conflict('route_unavailable', 'Trajeto sem cobertura. Solicite medição assistida.');
    return {
      meters: Math.max(1, Math.round(summary.distance)),
      minutes: Math.ceil(summary.duration / 60),
      seconds: Math.max(1, Math.round(summary.duration)),
      geometry: { type: 'LineString', coordinates: geometry.coordinates },
    };
  },
  async matrix(origins, destination, fetcher) {
    const points = matrixPoints(origins, destination);
    const url = new URL(base);
    if (url.protocol !== 'https:' || url.username || url.password) throw matrixFailed();
    url.pathname = url.pathname.replace(/\/$/, '') + '/v2/matrix/driving-car';
    const result = await askMatrix(url, {
      method: 'POST',
      headers: { Authorization: apiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        locations: points,
        sources: origins.map((_, i) => String(i)),
        destinations: [String(origins.length)],
        metrics: ['duration', 'distance'],
        units: 'm',
      }),
    }, fetcher);
    return reaches(result?.durations, result?.distances, origins.length);
  },
});

/** The routers configured in this deployment, in order of preference. Empty: assisted measurement only. */
export function routersFromEnv(get: (name: string) => string | undefined): RideRouter[] {
  const routers: RideRouter[] = [];
  const orsKey = get('ORS_API_KEY')?.trim();
  if (orsKey) routers.push(openRouteServiceRouter(orsKey, get('ORS_URL')?.trim() || ORS_BASE));
  const osrm = get('OSRM_URL')?.trim();
  if (osrm) routers.push(osrmRouter(osrm));
  return routers;
}

/** Tries each router in order. Bad input and "no road" stop at once; an outage moves to the next router. */
export async function measureWithRouters(
  routers: RideRouter[],
  coordinates: Coordinate[],
  fetcher: typeof fetch,
  used?: MapUsed,
): Promise<RouteMeasurement & { router: string }> {
  if (routers.length === 0) throw errors.conflict('route_unavailable', 'Use a medição assistida deste trajeto.');
  return await inTurn(routers, 'route', async (router) => ({ ...(await router.measure(coordinates, fetcher)), router: router.name }), used);
}

/** The same turn for the matrix: how long each origin takes to the destination. */
export async function reachWithRouters(
  routers: RideRouter[],
  origins: Coordinate[],
  destination: Coordinate,
  fetcher: typeof fetch,
  used?: MapUsed,
): Promise<Reach[]> {
  if (routers.length === 0) throw matrixFailed();
  return await inTurn(routers, 'matrix', (router) => router.matrix(origins, destination, fetcher), used);
}

async function inTurn<T>(routers: RideRouter[], kind: 'route' | 'matrix', ask: (router: RideRouter) => Promise<T>, used?: MapUsed): Promise<T> {
  let last: unknown;
  for (const router of routers) {
    try {
      const answer = await ask(router);
      used?.(router.name, kind, true);
      return answer;
    } catch (error) {
      const answered = error instanceof HttpError && error.status !== 502;
      // A bad input asked nothing of the provider
      if (!answered || error.status !== 400) used?.(router.name, kind, answered);
      if (answered) throw error;
      last = error;
    }
  }
  throw last;
}
