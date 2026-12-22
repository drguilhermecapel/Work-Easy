import { errors } from '../_shared/http.ts';
import type { MeasureDeps } from '../_shared/ride-measure.ts';
import { routersFromEnv } from '../_shared/ride-router.ts';
import { serviceClient } from './supabase.ts';

/** Database and routers of this deployment for `measurePreparedRoute`. */
export const measureDeps = (): MeasureDeps => ({
  routers: routersFromEnv((name) => Deno.env.get(name)),
  fetcher: fetch,
  getInput: async (id, user) => {
    const { data, error } = await serviceClient().rpc('ride_measure_input', { p_route: id, p_user: user });
    if (error || !data)
      throw errors.conflict('route_unavailable', 'Este trajeto não pode ser medido automaticamente.');
    return data;
  },
  commit: async (id, user, version, measurement) => {
    const { error } = await serviceClient().rpc('ride_measure_commit', {
      p_route: id,
      p_user: user,
      p_version: version,
      p_meters: measurement.meters,
      p_minutes: measurement.minutes,
      p_geometry: measurement.geometry,
    });
    if (error) throw errors.conflict('route_unavailable', 'O trajeto mudou ou venceu. Confira os pontos.');
  },
});
