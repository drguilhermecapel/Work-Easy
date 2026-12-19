import { authenticate, config, serve, serviceClient } from '../_runtime/supabase.ts';
import { errors } from '../_shared/http.ts';
import { rideGeocode } from './handler.ts';
// A deployment check can verify configuration without sending an address,
// creating a test account or exposing the credential in the response.
console.info(JSON.stringify({ event: 'ride_geocode_ready', geoapifyConfigured: !!Deno.env.get('GEOAPIFY_API_KEY')?.trim() }));

serve((req) =>
  rideGeocode(req, {
    cors: { siteUrl: config.siteUrl, allowDevOrigins: config.allowDevOrigins },
    authenticate: async (request) => (await authenticate(request))?.user.id ?? null,
    geocoderBase: Deno.env.get('GEOCODER_URL'),
    geoapifyApiKey: Deno.env.get('GEOAPIFY_API_KEY'),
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
