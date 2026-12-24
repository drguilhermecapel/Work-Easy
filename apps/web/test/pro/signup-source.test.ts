import { beforeEach, describe, expect, it, vi } from 'vitest';
import { captureSignupSource, storedSignupSource } from '../../lib/signupSource';

// Plan LO-07: the recruiting channel comes from ?origem= in the QR link and is recorded once, at registration.
const calls: Array<{ name: string; args: unknown }> = [];
let answer: { data: unknown; error: unknown } = { data: true, error: null };

vi.mock('../../lib/supabase', () => ({
  backendEnabled: true,
  supabase: {
    rpc: async (name: string, args: unknown) => {
      calls.push({ name, args });
      if (name === 'become_provider') return { data: 'prov-1', error: null };
      return answer;
    },
  },
}));

const { becomeProvider, recordSignupSource } = await import('../../services/providers');
const input = { displayName: 'Ana Souza', slug: 'ana-souza', occupation: 'diarista' };

describe('signup source (plan LO-07)', () => {
  beforeEach(() => {
    calls.length = 0;
    answer = { data: true, error: null };
    window.localStorage.clear();
  });

  it('keeps only a channel from the list, also after the # of the native shells', () => {
    expect(captureSignupSource('?origem=anuncio')).toBeNull();
    expect(storedSignupSource()).toBeNull();
    expect(captureSignupSource('', '#/para-profissionais?origem=escola')).toBe('escola');
    expect(storedSignupSource()).toBe('escola');
    expect(captureSignupSource('?origem=portaria&ui=nova')).toBe('portaria');
    expect(storedSignupSource()).toBe('portaria');
  });

  it('forgets the channel after 30 days', () => {
    captureSignupSource('?origem=comercio', '', 0);
    expect(storedSignupSource(29 * 24 * 3600 * 1000)).toBe('comercio');
    expect(storedSignupSource(31 * 24 * 3600 * 1000)).toBeNull();
  });

  it('records the channel of the link when the registration is created, once', async () => {
    captureSignupSource('?origem=portaria');
    await expect(becomeProvider(input)).resolves.toBe('prov-1');
    expect(calls.map(call => call.name)).toEqual(['become_provider', 'record_signup_source']);
    expect(calls[1].args).toEqual({ p_source: 'portaria' });
    expect(storedSignupSource()).toBeNull();
  });

  it('records nothing without a channel in the link', async () => {
    await expect(becomeProvider(input)).resolves.toBe('prov-1');
    expect(calls.map(call => call.name)).toEqual(['become_provider']);
  });

  it('never blocks the registration when recording fails', async () => {
    captureSignupSource('?origem=escola');
    answer = { data: null, error: { code: 'P0001', message: 'invalid_input' } };
    await expect(becomeProvider(input)).resolves.toBe('prov-1');
    await expect(recordSignupSource()).resolves.toBe(false);
  });
});
