import { mapUsed } from '../_runtime/map-usage.ts';
import { authenticate, config, serve, serviceClient } from '../_runtime/supabase.ts';
import { errors } from '../_shared/http.ts';
import { publicLimitKey } from '../_shared/public-limit.ts';
import { routersFromEnv } from '../_shared/ride-router.ts';
import { type Asker, rideEstimate } from './handler.ts';

// Published without the gateway's JWT check (config.toml): a visitor has no session. The handler authenticates
// whoever has one, and the database refuses a visitor while the signal "guest_price" is off.
const person = (asker: Asker) => ('user' in asker ? asker.user : null);

serve((req) =>
  rideEstimate(req, {
    cors: { siteUrl: config.siteUrl, allowDevOrigins: config.allowDevOrigins },
    authenticate: async (request) => (await authenticate(request))?.user.id ?? null,
    visitorKey: (request) =>
      publicLimitKey(
        request,
        Deno.env.get('RIDE_PUBLIC_SALT') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'),
        // Its own count: the digest differs from the one of the address search
        `price ${new Date().toISOString().slice(0, 10)}`,
      ),
    routers: routersFromEnv((name) => Deno.env.get(name)),
    fetcher: fetch,
    used: mapUsed,
    gate: async (asker, origin, destination) => {
      const { data, error } = await serviceClient().rpc('ride_estimate_gate', {
        p_user: person(asker),
        p_key: 'key' in asker ? asker.key : null,
        p_origin: origin,
        p_destination: destination,
      });
      if (!error && data) return data;
      if (error?.message?.includes('rate_limited'))
        throw errors.tooMany('rate_limited', 'Muitas consultas de preço hoje.');
      if (error?.message?.includes('not_allowed')) throw 'key' in asker ? errors.unauthorized() : errors.notAllowed();
      throw new Error('ride_estimate_gate failed');
    },
    options: async (asker, areas, measured, origin) => {
      const { data, error } = await serviceClient().rpc('ride_estimate_options', {
        p_user: person(asker),
        p_origin: areas.origin,
        p_destination: areas.destination,
        p_meters: measured.meters,
        p_minutes: measured.minutes,
        p_lat: origin.lat,
        p_lng: origin.lng,
      });
      if (error || !data) throw new Error('ride_estimate_options failed');
      return data;
    },
  }),
);
