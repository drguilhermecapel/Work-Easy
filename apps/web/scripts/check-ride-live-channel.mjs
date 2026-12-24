// Plan DM-06: who can join the live channel of a ride, on a real project (the rehearsal). Run in apps/web:
// node scripts/check-ride-live-channel.mjs
// Inject through the environment: VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY, WORKEASY_TEST_LEG (a ride under
// way), WORKEASY_TEST_PASSENGER_TOKEN and WORKEASY_TEST_OUTSIDER_TOKEN (sessions of test accounts). It creates and
// changes nothing. While it listens (50 s), move the phone of the driver; it prints the delay of what arrived.
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { checkPublicKey } from '../lib/supabaseKey.ts';

const JOIN_MS = 8_000;
const LISTEN_MS = 50_000;
const later = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Middle value, in milliseconds; null without samples. */
export function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2);
}

/** What the run proves. The passenger joins, nobody else hears anything; positions only if one was sent meanwhile. */
export function verdict({ passenger, outsider, anyone, delays }) {
  const p50 = median(delays);
  return {
    passenger_joined: passenger.joined,
    outsider_refused: !outsider.joined && outsider.messages === 0,
    // Joining a public channel of the same name is allowed while "Allow public access" is on, but nothing goes there
    public_channel_silent: anyone.messages === 0,
    public_access_off: !anyone.joined,
    positions: delays.length,
    delay_p50_ms: p50,
    passed: passenger.joined && !outsider.joined && outsider.messages === 0 && !anyone.joined && anyone.messages === 0 && p50 !== null && p50 <= 2_000,
  };
}

const client = (url, key, token) =>
  createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, ...(token ? { accessToken: async () => token } : {}) });

async function listen(connection, topic, isPrivate, onMessage = () => undefined) {
  const seen = { joined: false, messages: 0 };
  const channel = connection.channel(topic, { config: { private: isPrivate } }).on('broadcast', { event: '*' }, (message) => {
    seen.messages += 1;
    onMessage(message);
  });
  await Promise.race([
    new Promise((resolve) => channel.subscribe((status) => {
      if (status === 'SUBSCRIBED') seen.joined = true;
      if (status !== 'CLOSED') resolve();
    })),
    later(JOIN_MS),
  ]);
  return seen;
}

export async function checkRideLiveChannel(env) {
  const url = env.VITE_SUPABASE_URL?.trim();
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  const { WORKEASY_TEST_LEG: leg, WORKEASY_TEST_PASSENGER_TOKEN: passengerToken, WORKEASY_TEST_OUTSIDER_TOKEN: outsiderToken } = env;
  if (!url || !key || !leg || !passengerToken || !outsiderToken) return { passed: false, error: 'missing_environment' };
  if (checkPublicKey(key) === 'refused') return { passed: false, error: 'use_the_publishable_key' };

  const passengerClient = client(url, key, passengerToken);
  const { data, error } = await passengerClient.rpc('ride_progress', { p_leg: leg });
  if (error) return { passed: false, error: 'ride_not_readable' };
  // Null when live_updates_enabled is off or the ride is not under way
  if (!data?.topic) return { passed: false, error: 'no_channel' };

  const delays = [];
  const [passenger, outsider, anyone] = await Promise.all([
    listen(passengerClient, data.topic, true, (message) => {
      if (message.event === 'position') delays.push(Date.now() - Date.parse(message.payload.at));
    }),
    listen(client(url, key, outsiderToken), data.topic, true),
    listen(client(url, key), data.topic, false),
  ]);
  await later(LISTEN_MS);
  return verdict({ passenger, outsider, anyone, delays });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const result = await checkRideLiveChannel(process.env);
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.passed ? 0 : result.error ? 2 : 1);
}
