import type { Coordinate, RouteMeasurement } from './ride-osrm.ts';
import { measureWithRouters, type RideRouter } from './ride-router.ts';

// Measures a prepared route by road: reads the points of the private case, asks the routers and writes the result.
// Shared by ride-route-measure and ride-request (plan CP-05), so both measure exactly the same way.

export type MeasureInput = { verified: true } | { version: number; coordinates: Coordinate[] };

export interface MeasureDeps {
  getInput(id: string, user: string): Promise<MeasureInput>;
  commit(id: string, user: string, version: number, result: Omit<RouteMeasurement, 'seconds'>): Promise<void>;
  /** In order of preference (EN-02). */
  routers: RideRouter[];
  fetcher: typeof fetch;
}

/** Does nothing when the route is already measured, so it can be repeated. */
export async function measurePreparedRoute(id: string, user: string, deps: MeasureDeps): Promise<void> {
  const input = await deps.getInput(id, user);
  if ('verified' in input) return;
  const { router: _router, seconds: _seconds, ...measurement } = await measureWithRouters(deps.routers, input.coordinates, deps.fetcher);
  await deps.commit(id, user, input.version, measurement);
}
