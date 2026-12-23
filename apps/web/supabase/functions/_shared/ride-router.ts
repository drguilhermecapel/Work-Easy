import { errors, HttpError } from './http.ts';
import { measureRideRoad, type Coordinate, type Geometry, type RouteMeasurement } from './ride-osrm.ts';

// Road routers behind one interface (plan EN-02). The hosted router (openrouteservice, free tier, key in
// ORS_API_KEY) comes first; the operator's OSRM (OSRM_URL) is the reserve. A router that is down or refuses
// passes the turn to the next one; "no road between these points" is an answer, not an outage, and stops.
// DM-07 adds the automatic reserve to the driver's navigation and the ordering of candidates by route time.

export interface RideRouter {
  /** Short name for logs and the measurement reference. */
  readonly name: string;
  measure(coordinates: Coordinate[], fetcher: typeof fetch): Promise<RouteMeasurement>;
}

export const osrmRouter = (base: string): RideRouter => ({
  name: 'osrm',
  measure: (coordinates, fetcher) => measureRideRoad(base, coordinates, fetcher),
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
): Promise<RouteMeasurement & { router: string }> {
  if (routers.length === 0) throw errors.conflict('route_unavailable', 'Use a medição assistida deste trajeto.');
  let last: unknown;
  for (const router of routers) {
    try {
      return { ...(await router.measure(coordinates, fetcher)), router: router.name };
    } catch (error) {
      if (error instanceof HttpError && error.status !== 502) throw error;
      last = error;
    }
  }
  throw last;
}
