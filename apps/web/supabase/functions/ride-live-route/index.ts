import { mapUsed } from '../_runtime/map-usage.ts';
import { config, must, serve, serviceClient } from '../_runtime/supabase.ts';
import type { Coordinate } from '../_shared/ride-osrm.ts';
import { routersFromEnv } from '../_shared/ride-router.ts';
import { liveRoute } from './handler.ts';

// Published without the gateway's JWT check (config.toml): the database calls it with the credential of the rides.
serve((req) =>
  liveRoute(req, {
    secret: config.rideCronSecret,
    routers: routersFromEnv((name) => Deno.env.get(name)),
    fetcher: fetch,
    used: mapUsed,
    claim: async (leg, request) =>
      must(await serviceClient().rpc('ride_live_route_claim', { p_leg: leg, p_request: request })) as Coordinate[] | null,
    commit: async (leg, request, seconds, path) => {
      must(await serviceClient().rpc('ride_live_route_commit', { p_leg: leg, p_request: request, p_seconds: seconds, p_path: path }));
    },
  }),
);
