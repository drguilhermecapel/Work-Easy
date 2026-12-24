import type { Coordinate } from '../_shared/ride-osrm.ts';
import { type MapUsed, measureWithRouters, type RideRouter } from '../_shared/ride-router.ts';
import { bearerToken, secretMatches } from '../_shared/secrets.ts';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
/** The database reads the line at every position of the car. */
const MAX_POINTS = 1000;

export interface LiveRouteDeps {
  secret: string | undefined;
  /** The two points of the order, once; null when it is unknown, already taken or older than 30 seconds. */
  claim(leg: string, request: string): Promise<Coordinate[] | null>;
  commit(leg: string, request: string, seconds: number, path: Coordinate[]): Promise<void>;
  routers: RideRouter[];
  fetcher: typeof fetch;
  used?: MapUsed;
}

/** At most MAX_POINTS, evenly taken, always with both ends. */
export function thin(path: Coordinate[]): Coordinate[] {
  if (path.length <= MAX_POINTS) return path;
  const step = (path.length - 1) / (MAX_POINTS - 1);
  return Array.from({ length: MAX_POINTS }, (_, i) => path[Math.round(i * step)]);
}

/**
 * Plan DM-08: the route from the car to the pickup or the destination, asked for by the database when it has none
 * to follow. The order brings only two codes; the points come from the database and go to the router without any
 * name or code of the ride. Without a route the forecast goes on by the straight line, so a refusal is no error.
 */
export async function liveRoute(req: Request, deps: LiveRouteDeps): Promise<Response> {
  if (req.method !== 'POST' && req.method !== 'HEAD') return new Response(null, { status: 405 });
  if (!secretMatches(bearerToken(req.headers.get('Authorization')), deps.secret)) return new Response(null, { status: 401 });
  if (req.method === 'HEAD') return new Response(null, { status: 204 });
  const body = await req.json().catch(() => null);
  const none = () => Response.json({ routed: false });
  if (!UUID.test(String(body?.leg)) || !UUID.test(String(body?.request)) || deps.routers.length === 0) return none();
  const points = await deps.claim(body.leg, body.request);
  if (!points) return none();
  try {
    const { seconds, geometry } = await measureWithRouters(deps.routers, points, deps.fetcher, deps.used);
    await deps.commit(body.leg, body.request, seconds, thin(geometry.coordinates));
  } catch (problem) {
    // The code of the refusal only: no point and no ride
    console.error('ride-live-route', (problem as { code?: string })?.code ?? 'failed');
    return none();
  }
  return Response.json({ routed: true });
}
