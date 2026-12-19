// Optional authenticated check. Run with Node 22.18+ in apps/web:
// node scripts/check-ride-geocode-live.mjs
// Inject the project URL, public key and an existing test session through the
// environment. Each search uses the account's quota. No account or ride is created.
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { checkPublicKey } from '../lib/supabaseKey.ts';

// Public places only. Bounds are south, north, west, east in decimal degrees.
const examples = [
  { q: 'Avenida Aratãs, São Paulo', name: /arat[aã]s/i, bounds: [-23.64, -23.59, -46.69, -46.63] },
  { q: 'Avenida Paulista, 1578, São Paulo', name: /paulista\D+1578\b|1578\D+paulista|masp|museu de arte de s[aã]o paulo/i, bounds: [-23.565, -23.558, -46.66, -46.652] },
  { q: 'Aeroporto de Congonhas, São Paulo', name: /congonhas|freitas nobre/i, bounds: [-23.64, -23.615, -46.67, -46.645] },
  { q: 'Cristo Redentor, Rio de Janeiro', name: /cristo redentor|christ the redeemer/i, bounds: [-22.96, -22.94, -43.22, -43.2] },
  { q: 'Tour Eiffel Paris', name: /eiffel/i, bounds: [48.853, 48.863, 2.289, 2.3] },
];

// Guard against accidentally sending an admin key or a session for another
// project. Supabase still authenticates the token on each request.
function testSession(token, origin) {
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return false;
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
    return payload.role === 'authenticated' && payload.iss === origin + '/auth/v1' &&
      Number.isFinite(payload.exp) && payload.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}

function validPlace(place) {
  return typeof place?.label === 'string' && place.label.trim() !== '' && typeof place.context === 'string' &&
    typeof place.approximate === 'boolean' &&
    Number.isFinite(place.lat) && Math.abs(place.lat) <= 90 && Number.isFinite(place.lng) && Math.abs(place.lng) <= 180 &&
    (place.area === null || (typeof place.area === 'string' && place.area.trim() !== ''));
}

// Never echo an upstream message, provider response, fetch error or headers.
function failure(status, code) {
  if (status === 401 || status === 403) return 'unauthorized';
  if (['provider_unavailable', 'provider_rate_limited', 'provider_timeout'].includes(code)) return code;
  if (status === 429) return 'rate_limited';
  if (['ride_feature_disabled', 'upstream_error', 'invalid_input'].includes(code)) return code;
  return 'request_failed';
}

export async function checkRideGeocode(env, request = fetch) {
  const url = env.SUPABASE_URL?.trim() || env.VITE_SUPABASE_URL?.trim() || '';
  const apikey = env.VITE_SUPABASE_ANON_KEY?.trim() || env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() || '';
  const token = env.WORKEASY_TEST_ACCESS_TOKEN?.trim() || '';
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(url))
    return { passed: false, error: 'Confira SUPABASE_URL ou VITE_SUPABASE_URL.' };
  const origin = new URL(url).origin;
  if (checkPublicKey(apikey) === 'refused')
    return { passed: false, error: 'Confira VITE_SUPABASE_ANON_KEY ou VITE_SUPABASE_PUBLISHABLE_KEY.' };
  if (!testSession(token, origin))
    return { passed: false, error: 'Confira WORKEASY_TEST_ACCESS_TOKEN e a validade da sessão do projeto.' };

  const checks = [];
  for (const { q, name, bounds: [south, north, west, east] } of examples) {
    if (checks.length) await wait(350);
    const start = performance.now();
    const check = { query: q, passed: false };
    checks.push(check);
    try {
      const response = await request(origin + '/functions/v1/ride-geocode', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(15000),
        headers: { apikey, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ q, provider: 'geoapify' }),
      });
      check.status = response.status;
      const body = await response.json().catch(() => null);
      if (!response.ok || body?.ok !== true) {
        check.error = failure(response.status, body?.error?.code);
        break;
      }
      const places = body.data?.places;
      if (Array.isArray(places) && places.some(p => p?.source !== 'geoapify')) {
        check.error = 'unexpected_provider';
        break;
      }
      if (!Array.isArray(places) || !places.every(validPlace)) {
        check.error = 'invalid_places';
        break;
      }
      check.suggestions = places.length;
      check.approximate = places.filter(p => p.approximate).length;
      check.matching = places.filter(p => p.lat >= south && p.lat <= north && p.lng >= west && p.lng <= east &&
        name.test(p.label + ' ' + p.context)).length;
      check.passed = check.matching > 0;
      if (!check.passed) check.error = places.length ? 'unexpected_location' : 'no_results';
    } catch {
      check.error = 'network_or_timeout';
      break;
    } finally {
      check.elapsed_ms = Math.round(performance.now() - start);
    }
  }
  return { requested_provider: 'geoapify', passed: checks.length === examples.length && checks.every(c => c.passed), checks };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv.length !== 2) {
    console.error('Use apenas as variáveis de ambiente. Este ensaio não aceita argumentos.');
    process.exitCode = 2;
  } else {
    const result = await checkRideGeocode(process.env);
    console.log(JSON.stringify(result, null, 2));
    if (!result.passed) process.exitCode = result.checks ? 1 : 2;
  }
}
