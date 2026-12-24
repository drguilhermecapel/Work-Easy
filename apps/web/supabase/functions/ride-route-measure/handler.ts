import { errors, readJson, route, type RouteOptions } from '../_shared/http.ts';
import { measurePreparedRoute, type MeasureDeps } from '../_shared/ride-measure.ts';
import { osrmRouter } from '../_shared/ride-router.ts';
interface Deps extends Omit<MeasureDeps, 'routers'> {
  cors: Pick<RouteOptions, 'siteUrl' | 'allowDevOrigins'>;
  authenticate(req: Request): Promise<string | null>;
  /** Routers in order of preference (EN-02). Without them, the single OSRM of osrmBase, if any. */
  routers?: MeasureDeps['routers'];
  osrmBase?: string;
}

/** Uses the configured road routers (hosted first, the operator's OSRM as reserve). Coordinates come
 * exclusively from the authorized private case. The estimates do not contain live traffic. */
export function routeMeasure(req: Request, deps: Deps): Promise<Response> {
  return route(req, { methods: ['POST'], ...deps.cors }, async () => {
    const user = await deps.authenticate(req);
    if (!user) throw errors.unauthorized();
    const body = await readJson(req, 512);
    if (
      !body ||
      typeof body !== 'object' ||
      !('route_id' in body) ||
      typeof body.route_id !== 'string' ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.route_id)
    )
      throw errors.invalidInput(['route_id']);
    const id = body.route_id;
    const routers = deps.routers ?? (deps.osrmBase ? [osrmRouter(deps.osrmBase)] : []);
    await measurePreparedRoute(id, user, { ...deps, routers });
    return { data: { verified: true } };
  });
}
