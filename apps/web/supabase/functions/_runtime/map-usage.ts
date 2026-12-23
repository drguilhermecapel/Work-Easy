import type { MapUsed } from '../_shared/ride-router.ts';
import { serviceClient } from './supabase.ts';

const runtime = (globalThis as { EdgeRuntime?: { waitUntil(work: Promise<unknown>): void } }).EdgeRuntime;

/** Counts the question by provider and day (plan DM-07), after the answer: a count lost is better than a ride delayed. */
export const mapUsed: MapUsed = (provider, kind, ok) => {
  const sent = Promise.resolve(serviceClient().rpc('ride_provider_used', { p_provider: provider, p_kind: kind, p_ok: ok }))
    .then(({ error }) => {
      if (error) console.error('ride-provider-used', error.code ?? 'failed');
    })
    .catch(() => console.error('ride-provider-used', 'failed'));
  runtime?.waitUntil(sent);
};
