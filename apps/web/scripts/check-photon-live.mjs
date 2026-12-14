// Run explicitly with Node 22.7+ using --experimental-transform-types.
// Two public landmarks exercise the production parser against the public Photon endpoint.
// No account, credentials, device position or ride request is used. This is not a device test.
import { GEOCODER_DEFAULT_URL, searchPlaces } from '../supabase/functions/_shared/ride-geocoder.ts';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const useCurl = process.argv.slice(2).includes('--curl');
if (process.argv.slice(2).some(arg => arg !== '--curl')) throw new Error('Use somente a opção --curl, quando necessária.');
const run = promisify(execFile);
// Optional transport for environments where curl has the permitted egress configuration.
// The production parser and its abort signal are still exercised. It does not test Deno egress.
const request = useCurl ? async (url, options) => {
  if (new URL(url).origin !== GEOCODER_DEFAULT_URL) throw new Error('Destino fora do ensaio público.');
  const { stdout } = await run('curl', [
    '--silent', '--show-error', '--max-time', '10', '--max-redirs', '0',
    '--header', 'Accept: application/json', '--header', 'User-Agent: WorkEasy-ride-geocode/1.0',
    '--write-out', '\n%{http_code}', String(url),
  ], { signal: options.signal, maxBuffer: 1024 * 1024 });
  const split = stdout.lastIndexOf('\n');
  return new Response(stdout.slice(0, split), { status: Number(stdout.slice(split + 1)) });
} : fetch;

const examples = [
  { query: 'Museu de Arte de São Paulo', bounds: [-24, -23, -47, -46] },
  { query: 'Tour Eiffel Paris', bounds: [48, 49, 2, 3] },
];
const checks = await Promise.all(examples.map(async ({ query, bounds }) => {
  const start = performance.now();
  try {
    const places = await searchPlaces(GEOCODER_DEFAULT_URL, query, null, request);
    const [south, north, west, east] = bounds;
    const matching = places.filter(p => p.lat > south && p.lat < north && p.lng > west && p.lng < east);
    return {
      query,
      passed: matching.length > 0,
      elapsed_ms: Math.round(performance.now() - start),
      suggestions: places.length,
      geographically_consistent: matching.length,
      // Results contain only the public landmarks used by this script.
      first_result: places[0] ?? null,
    };
  } catch (error) {
    return { query, passed: false, elapsed_ms: Math.round(performance.now() - start), error: error.message };
  }
}));
console.log(JSON.stringify({
  checked_at_utc: new Date().toISOString(),
  endpoint: GEOCODER_DEFAULT_URL,
  production_parser: true,
  transport: useCurl ? 'curl' : 'native-fetch',
  authenticated_production_function: false,
  physical_mobile_devices: false,
  checks,
}, null, 2));
if (checks.some(check => !check.passed)) process.exitCode = 1;
