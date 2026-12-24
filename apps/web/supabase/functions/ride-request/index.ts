import { measureDeps } from '../_runtime/ride-measure.ts';
import { authenticate, config, serve } from '../_runtime/supabase.ts';
import { errors, HttpError } from '../_shared/http.ts';
import { rideRequest, type Rider } from './handler.ts';

/** A refusal of the database keeps its code, so the screen can say what to do; anything else is a failure of ours. */
const must = <T>({ data, error }: { data: unknown; error: { message: string; code?: string } | null }): T => {
  if (!error) return data as T;
  if (error.message === 'not_allowed') throw errors.notAllowed();
  if (error.code === 'P0001' && /^[a-z0-9_]{1,60}$/.test(error.message))
    throw new HttpError(409, error.message, 'O pedido não foi concluído.');
  throw new Error(`ride request failed: ${error.code ?? 'unknown'}`);
};

serve((req) =>
  rideRequest(req, {
    ...measureDeps(),
    cors: { siteUrl: config.siteUrl, allowDevOrigins: config.allowDevOrigins },
    rider: async (request): Promise<Rider | null> => {
      const caller = await authenticate(request);
      if (!caller) return null;
      const { db, user } = caller;
      return {
        id: user.id,
        begin: async (key, origin, destination, notice) =>
          must(
            await db.rpc('ride_request_begin', { p_key: key, p_origin: origin, p_destination: destination, p_notice: notice }),
          ),
        choose: async (route, option) => {
          must(await db.rpc('ride_choose_class', { p_route: route, p_code: option, p_departure: null }));
        },
        quote: async (key, begun) =>
          must<{ id: string }>(
            await db.rpc('ride_quote', {
              p_key: key,
              p_booking: null,
              p_scheduled_at: null,
              p_legs: [{ route_id: begun.route, origin: begun.origin, destination: begun.destination, payer: 'passenger' }],
            }),
          ).id,
        confirm: async (quote, expectedCents) =>
          must(await db.rpc('ride_request_confirm', { p_quote: quote, p_expected_cents: expectedCents })),
      };
    },
  }),
);
