import { HttpError } from './http.ts';
import type { Coordinate, RouteMeasurement } from './ride-osrm.ts';
import { type MapUsed, measureWithRouters, type Reach, reachWithRouters, type RideRouter } from './ride-router.ts';

// Measures a prepared route by road: reads the points of the private case, asks the routers and writes the result.
// Shared by ride-route-measure and ride-request (plan CP-05), so both measure exactly the same way.

/** `proximity`: the dispatch of the place is by position, and nobody measures by hand there. */
export type MeasureInput = { verified: true } | { version: number; coordinates: Coordinate[]; proximity?: boolean };
/** Rounded points, without who drives: the answer goes back in the same order. */
export interface RankInput {
  request: string;
  pickup: Coordinate;
  drivers: Coordinate[];
}

export interface MeasureDeps {
  getInput(id: string, user: string): Promise<MeasureInput>;
  commit(id: string, user: string, version: number, result: Omit<RouteMeasurement, 'seconds'>): Promise<void>;
  /** In order of preference (EN-02). */
  routers: RideRouter[];
  fetcher: typeof fetch;
  used?: MapUsed;
  /** Plan DM-07: the drivers near the pickup, ordered by the time of the way. Null when there is nothing to order. */
  rankInput?(id: string): Promise<RankInput | null>;
  rankCommit?(id: string, request: string, rows: Reach[]): Promise<void>;
}

/** Without an answer the search goes on by the straight line, so nothing here may stop the request. */
async function rankDrivers(id: string, deps: MeasureDeps): Promise<void> {
  if (!deps.rankInput || !deps.rankCommit || deps.routers.length === 0) return;
  try {
    const input = await deps.rankInput(id);
    if (!input?.drivers.length) return;
    await deps.rankCommit(id, input.request, await reachWithRouters(deps.routers, input.drivers, input.pickup, deps.fetcher, deps.used));
  } catch (problem) {
    // The code of the failure only: no point and no ride
    console.error('ride-rank', problem instanceof HttpError ? problem.code : 'failed');
  }
}

async function measure(id: string, user: string, input: Exclude<MeasureInput, { verified: true }>, deps: MeasureDeps): Promise<void> {
  try {
    const { router: _router, seconds: _seconds, ...measurement } = await measureWithRouters(deps.routers, input.coordinates, deps.fetcher, deps.used);
    await deps.commit(id, user, input.version, measurement);
  } catch (problem) {
    const down = deps.routers.length === 0 || !(problem instanceof HttpError) || problem.status === 502;
    if (input.proximity && down) throw new HttpError(503, 'upstream_error', 'Não deu para calcular o caminho agora. Tente de novo.');
    throw problem;
  }
}

/** Measures once and orders the drivers near, at the same time. Can be repeated: a measured route is not measured again. */
export async function measurePreparedRoute(id: string, user: string, deps: MeasureDeps): Promise<void> {
  const input = await deps.getInput(id, user);
  await Promise.all(['verified' in input ? undefined : measure(id, user, input, deps), rankDrivers(id, deps)]);
}
