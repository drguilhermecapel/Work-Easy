import { createClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, type ProFake } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { getMyPaymentAccount } = await import('../../services/proBilling');
const invoke = vi.fn();
const fake = supabase as unknown as Omit<ProFake, 'functions'> & { functions: unknown };

// While the app does not keep the payment (DD240), every screen that says whether the client can pay in it reads this
describe('the account that waits for the approval of Asaas', () => {
  const account = (status: string) => {
    fake.tables = { provider_payment_accounts: () => ok({ status, created_at: null }) };
  };
  beforeEach(() => {
    fake.reset();
    fake.functions = { invoke };
    invoke.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is asked about on each read, and is ready as soon as Asaas approves it', async () => {
    account('pending_kyc');
    invoke.mockResolvedValue({ data: { ok: true, data: { status: 'active' } }, error: null });
    await expect(getMyPaymentAccount('p-1')).resolves.toMatchObject({ status: 'active' });
    expect(invoke).toHaveBeenCalledExactlyOnceWith('asaas-onboard', expect.objectContaining({ body: { action: 'refresh_approval' } }));
  });

  it('goes on waiting when nobody says it was approved', async () => {
    account('pending_kyc');
    for (const answer of [{ data: { ok: true, data: { status: 'pending_kyc' } }, error: null }, { data: null, error: new Error('timeout') }]) {
      invoke.mockResolvedValueOnce(answer);
      await expect(getMyPaymentAccount('p-1')).resolves.toMatchObject({ status: 'pending_kyc' });
    }
  });

  it('does not keep the screen closed when no answer comes: 5 seconds later it opens, and the account goes on waiting', async () => {
    account('pending_kyc');
    // The real client of the functions, and a server that takes the request and never answers
    const asked = vi.fn();
    const silent: typeof fetch = (input, init) => new Promise((_resolve, reject) => {
      asked(String(input));
      init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
    fake.functions = createClient('http://localhost', 'sb_publishable_test', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: silent },
    }).functions;
    vi.useFakeTimers();
    let read: unknown = 'closed';
    void getMyPaymentAccount('p-1').then(row => {
      read = row;
    });
    await vi.advanceTimersByTimeAsync(4_900);
    expect(asked).toHaveBeenCalledExactlyOnceWith('http://localhost/functions/v1/asaas-onboard');
    expect(read).toBe('closed');
    await vi.advanceTimersByTimeAsync(100);
    expect(read).toMatchObject({ status: 'pending_kyc' });
  });

  it('asks nothing about the other states', async () => {
    for (const status of ['active', 'creating', 'key_not_stored', 'key_not_returned']) {
      account(status);
      await expect(getMyPaymentAccount('p-1')).resolves.toMatchObject({ status });
    }
    expect(invoke).not.toHaveBeenCalled();
  });
});
