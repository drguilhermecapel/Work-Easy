import { measureDeps } from '../_runtime/ride-measure.ts';
import { authenticate, config, serve } from '../_runtime/supabase.ts';
import { routeMeasure } from './handler.ts';
serve((req) =>
  routeMeasure(req, {
    ...measureDeps(),
    cors: { siteUrl: config.siteUrl, allowDevOrigins: config.allowDevOrigins },
    authenticate: async (request) => (await authenticate(request))?.user.id ?? null,
  }),
);
