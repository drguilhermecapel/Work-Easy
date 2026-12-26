import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@supabase/supabase-js', async importOriginal => {
  const actual = await importOriginal<typeof import('@supabase/supabase-js')>();
  return { ...actual, createClient: vi.fn(actual.createClient) };
});

// A session in the URL hash, as the implicit flow delivers it. The tokens belong to
// some other account: the app must not install them just because they are in the link.
const FOREIGN_SESSION_HASH =
  '#access_token=foreign-access-token&refresh_token=foreign-refresh-token&expires_in=3600' +
  '&expires_at=4102444800&token_type=bearer&type=magiclink';

const foreignUserResponse = (): Response =>
  new Response(
    JSON.stringify({ id: 'foreign-user', aud: 'authenticated', email: 'outra@example.com', app_metadata: {}, user_metadata: {} }),
    { status: 200, headers: { 'content-type': 'application/json' } },
  );

describe('supabase client sign-in callbacks', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_TESTKEY');
    localStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    window.history.replaceState(null, '', '/');
    localStorage.clear();
  });

  it('creates the client with the PKCE flow and keeps the URL detection the callback needs', async () => {
    await import('../lib/supabase');
    const { createClient } = await import('@supabase/supabase-js');
    expect(vi.mocked(createClient)).toHaveBeenCalledWith(
      'https://example.supabase.co',
      'sb_publishable_TESTKEY',
      expect.objectContaining({ auth: expect.objectContaining({ flowType: 'pkce', detectSessionInUrl: true }) }),
    );
  });

  it('gives up on a server that does not answer, but not on a file or a function', async () => {
    vi.useFakeTimers();
    try {
      const signals = new Map<string, AbortSignal | null | undefined>();
      vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        signals.set(new URL(String(input)).pathname, init?.signal);
        return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('signal is aborted without reason', 'AbortError'))));
      }));
      const { supabase } = await import('../lib/supabase');
      const { toAppError } = await import('../lib/errors');
      const read = supabase!.from('profiles').select('id').then(answer => answer);
      const code = supabase!.auth.signInWithOtp({ email: 'ana@example.com' });
      void supabase!.functions.invoke('payments-create');
      // The sign-in makes its key in a thread that this clock does not move: the wait counts from the moment the three have left
      await vi.waitFor(() => expect(signals.size).toBe(3), { timeout: 10_000, interval: 5 });
      await vi.advanceTimersByTimeAsync(19_000);
      expect(signals.get('/rest/v1/profiles')?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(2_000);
      expect(toAppError((await read).error).code).toBe('timeout');
      expect(toAppError((await code).error).code).toBe('timeout');
      expect(signals.get('/functions/v1/payments-create')?.aborted).toBeFalsy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits for what may be saved already: trying again would book a second hour', async () => {
    vi.useFakeTimers();
    try {
      // The server saves at once, and the answer takes 25 seconds to come back
      vi.stubGlobal('fetch', vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('signal is aborted without reason', 'AbortError')));
        setTimeout(() => resolve(new Response('"book-1"', { status: 200, headers: { 'content-type': 'application/json' } })), 25_000);
      })));
      const { supabase } = await import('../lib/supabase');
      const client = supabase as unknown as { rpc(name: string): PromiseLike<{ data: unknown; error: unknown }> };
      const rpc = (name: string) => client.rpc(name);
      const saves = ['book_direct', 'book_instant', 'accept_proposal', 'accept_request_offer', 'create_own_booking', 'transition_booking'].map(name => rpc(name).then(answer => answer));
      const line = supabase!.from('quotes').insert({} as never).select('id').then(answer => answer);
      const read = rpc('available_slots').then(answer => answer);
      await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(8), { timeout: 10_000, interval: 5 });
      await vi.advanceTimersByTimeAsync(26_000);
      for (const save of await Promise.all(saves)) expect(save).toMatchObject({ data: 'book-1', error: null });
      expect((await line).error).toBeNull();
      expect((await read).error).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits for a photo that goes inside a call to the database, and for the check of the sign-in code', async () => {
    vi.useFakeTimers();
    try {
      const signals = new Map<string, AbortSignal | null | undefined>();
      vi.stubGlobal('fetch', vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        signals.set(new URL(String(input)).pathname, init?.signal);
        return new Promise<Response>(() => undefined);
      }));
      const { attendanceAction } = await import('../services/teamAttendance');
      const { supabase } = await import('../lib/supabase');
      const mark = { kind: 'in', method: 'manual', reason: 'Esqueci o celular', worked_at: '2030-01-14T10:00:00Z' } as const;
      void attendanceAction('mark', 'shift-1', { ...mark, file: { type: 'image/jpeg', base64: 'A'.repeat(2_000_000) } });
      // The server takes each code only once
      void supabase!.auth.verifyOtp({ email: 'ana@example.com', token: '123456', type: 'email' });
      await vi.waitFor(() => expect(signals.size).toBe(2), { timeout: 10_000, interval: 5 });
      await vi.advanceTimersByTimeAsync(30_000);
      expect(signals.get('/rest/v1/rpc/team_attendance_action')?.aborted).toBeFalsy();
      expect(signals.get('/auth/v1/verify')?.aborted).toBeFalsy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not install a session from tokens in the URL hash', async () => {
    window.history.replaceState(null, '', `/conta${FOREIGN_SESSION_HASH}`);
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (String(input).endsWith('/auth/v1/user') ? foreignUserResponse() : new Response('{}', { status: 404 }))));

    const { supabase } = await import('../lib/supabase');
    expect(supabase).not.toBeNull();
    const { data } = await supabase!.auth.getSession();
    expect(data.session).toBeNull();
  });
});
