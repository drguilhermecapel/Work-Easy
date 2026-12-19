import { authenticate, config, serve, serviceClient } from '../_runtime/supabase.ts';
import { errors } from '../_shared/http.ts';
import { rideGeocode } from './handler.ts';
serve((req) =>
  rideGeocode(req, {
    cors: { siteUrl: config.siteUrl, allowDevOrigins: config.allowDevOrigins },
    authenticate: async (request) => (await authenticate(request))?.user.id ?? null,
    geocoderBase: Deno.env.get('GEOCODER_URL'),
    fetcher: fetch,
    report: failure => console.warn(JSON.stringify({ event: 'ride_geocode_failure', ...failure })),
    gate: async (user) => {
      const { error } = await serviceClient().rpc('ride_geocode_gate', { p_user: user });
      if (!error) return;
      if (error.message?.includes('rate_limited'))
        throw errors.tooMany('rate_limited', 'Muitas buscas em pouco tempo. Aguarde um minuto e tente de novo.');
      if (error.message?.includes('ride_feature_disabled'))
        throw errors.conflict('ride_feature_disabled', 'A busca de endereços não está disponível agora.');
      throw errors.notAllowed();
    },
    areas: async (points) => {
      const { data, error } = await serviceClient().rpc('ride_geocode_areas', { p_points: points });
      if (error || !Array.isArray(data)) throw new Error('areas unavailable');
      return data;
    },
  }),
);
