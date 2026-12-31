// Minimal stand-in for the Supabase client used by services and AuthContext.
// Records every call so tests can assert what the app sent. Plain functions
// (not vi.fn) so vi.restoreAllMocks in test/setup.ts does not reset them.

export interface Result {
  data: unknown;
  error: unknown;
}

export interface TableCall {
  table: string;
  op: 'select' | 'insert' | 'update' | 'delete';
  columns?: string;
  payload?: unknown;
  filters: Array<[op: string, column: string, value: unknown]>;
  single?: 'single' | 'maybe';
}

export type TableHandler = (call: TableCall) => Result;

interface FakeUser {
  id: string;
  email?: string;
  phone?: string;
}

interface FakeSession {
  access_token: string;
  user: FakeUser;
}

type AuthListener = (event: string, session: FakeSession | null) => void;

/** A realtime channel of the test: `emit` plays what the server would send. */
export interface FakeChannel {
  name: string;
  /** Filters asked for in postgres_changes. */
  filters: Array<Record<string, unknown>>;
  open: boolean;
  /** Asked for as private (DM-06). */
  private: boolean;
  emit: (type: 'postgres_changes' | 'system' | 'broadcast', payload: unknown) => void;
  status: (value: string) => void;
}

export interface FakeSupabase {
  /** Every realtime channel opened since the last reset, closed ones included. */
  channels: FakeChannel[];
  /** Configure per test */
  session: FakeSession | null;
  tables: Record<string, TableHandler>;
  rpcs: Record<string, (args: Record<string, unknown> | undefined) => Result>;
  /** An answer may be a promise, so a handler can run the real Edge Function (test/functions/clientContract.ts). */
  functionsHandlers: Record<string, (body: unknown) => Result | Promise<Result>>;
  /** Recorded calls */
  tableCalls: TableCall[];
  rpcCalls: Array<{ name: string; args: Record<string, unknown> | undefined }>;
  functionCalls: Array<{ name: string; body: unknown }>;
  /** What each `functions.invoke` call passed besides the body (method, headers), in the same order as `functionCalls`. */
  functionOptions: Array<{ method?: string; headers?: Record<string, string> }>;
  authCalls: Array<{ method: string; args: unknown }>;
  /** Answers of the sign-in service in place of the ones below (e.g. a code it refuses). */
  authHandlers: {
    signInWithOtp?: (args: unknown) => { data: object; error: unknown };
    verifyOtp?: (args: unknown) => { data: { user: FakeUser | null; session: FakeSession | null }; error: unknown };
  };
  reset: () => void;
  signIn: (user: FakeUser) => void;
  // Client surface
  channel: (name: string, options?: { config?: { private?: boolean } }) => unknown;
  removeChannel: (channel: unknown) => Promise<'ok'>;
  from: (table: string) => unknown;
  rpc: (name: string, args?: Record<string, unknown>) => Promise<Result>;
  functions: {
    invoke: (name: string, options?: { body?: unknown; method?: string; headers?: Record<string, string> }) => Promise<Result>;
  };
  auth: {
    getSession: () => Promise<{ data: { session: FakeSession | null }; error: null }>;
    onAuthStateChange: (cb: AuthListener) => { data: { subscription: { unsubscribe: () => void } } };
    signInWithOtp: (args: unknown) => Promise<{ data: object; error: unknown }>;
    verifyOtp: (args: unknown) => Promise<{ data: { user: FakeUser | null; session: FakeSession | null }; error: unknown }>;
    signOut: () => Promise<{ error: null }>;
  };
}

const ok = (data: unknown): Result => ({ data, error: null });

export const createFakeSupabase = (): FakeSupabase => {
  let listeners: AuthListener[] = [];

  const fake: FakeSupabase = {
    session: null,
    tables: {},
    rpcs: {},
    functionsHandlers: {},
    tableCalls: [],
    rpcCalls: [],
    functionCalls: [],
    functionOptions: [],
    authCalls: [],
    authHandlers: {},
    channels: [],

    reset() {
      fake.channels = [];
      fake.session = null;
      fake.tables = {};
      fake.rpcs = {};
      fake.functionsHandlers = {};
      fake.tableCalls = [];
      fake.rpcCalls = [];
      fake.functionCalls = [];
      fake.functionOptions = [];
      fake.authCalls = [];
      fake.authHandlers = {};
      listeners = [];
    },

    signIn(user) {
      fake.session = { access_token: 'test-token', user };
      for (const listener of listeners) listener('SIGNED_IN', fake.session);
    },

    channel(name: string, options?: { config?: { private?: boolean } }) {
      const handlers: Array<[type: string, handler: (payload: unknown) => void]> = [];
      let onStatus: (value: string) => void = () => undefined;
      const built = {
        name,
        filters: [] as FakeChannel['filters'],
        open: false,
        private: options?.config?.private === true,
        emit: (type: string, payload: unknown) => handlers.filter(([of]) => of === type).forEach(([, run]) => run(payload)),
        status: (value: string) => onStatus(value),
        on(type: string, filter: Record<string, unknown>, handler: (payload: unknown) => void) {
          handlers.push([type, handler]);
          if (type === 'postgres_changes') built.filters.push(filter);
          return built;
        },
        subscribe(callback?: (value: string) => void) {
          if (callback) onStatus = callback;
          built.open = true;
          return built;
        },
      };
      fake.channels.push(built);
      return built;
    },

    async removeChannel(channel: unknown) {
      (channel as FakeChannel).open = false;
      return 'ok';
    },

    from(table: string) {
      const call: TableCall = { table, op: 'select', filters: [] };
      const builder = {
        select(columns?: string) {
          if (call.op === 'select') call.columns = columns;
          return builder;
        },
        insert(payload: unknown) {
          call.op = 'insert';
          call.payload = payload;
          return builder;
        },
        update(payload: unknown) {
          call.op = 'update';
          call.payload = payload;
          return builder;
        },
        delete() {
          call.op = 'delete';
          return builder;
        },
        eq(column: string, value: unknown) {
          call.filters.push(['eq', column, value]);
          return builder;
        },
        in(column: string, value: unknown) {
          call.filters.push(['in', column, value]);
          return builder;
        },
        or(conditions: string) {
          call.filters.push(['or', '', conditions]);
          return builder;
        },
        order() {
          return builder;
        },
        limit() {
          return builder;
        },
        single() {
          call.single = 'single';
          return builder;
        },
        maybeSingle() {
          call.single = 'maybe';
          return builder;
        },
        then<T>(resolve: (value: Result) => T, reject?: (reason: unknown) => T) {
          return Promise.resolve()
            .then(() => {
              fake.tableCalls.push(call);
              const handler = fake.tables[table];
              return handler ? handler(call) : ok(call.single ? null : []);
            })
            .then(resolve, reject);
        },
      };
      return builder;
    },

    async rpc(name, args) {
      fake.rpcCalls.push({ name, args });
      return fake.rpcs[name]?.(args) ?? ok(null);
    },

    functions: {
      async invoke(name, options) {
        fake.functionCalls.push({ name, body: options?.body });
        fake.functionOptions.push({ method: options?.method, headers: options?.headers });
        return fake.functionsHandlers[name]?.(options?.body) ?? ok({ ok: true, data: null });
      },
    },

    auth: {
      async getSession() {
        return { data: { session: fake.session }, error: null };
      },
      onAuthStateChange(cb) {
        listeners.push(cb);
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                listeners = listeners.filter(l => l !== cb);
              },
            },
          },
        };
      },
      async signInWithOtp(args) {
        fake.authCalls.push({ method: 'signInWithOtp', args });
        return fake.authHandlers.signInWithOtp?.(args) ?? { data: {}, error: null };
      },
      async verifyOtp(args) {
        fake.authCalls.push({ method: 'verifyOtp', args });
        if (fake.authHandlers.verifyOtp) return fake.authHandlers.verifyOtp(args);
        const user = { id: 'user-otp', email: (args as { email?: string }).email };
        fake.signIn(user);
        return { data: { user, session: fake.session }, error: null };
      },
      async signOut() {
        fake.authCalls.push({ method: 'signOut', args: null });
        fake.session = null;
        for (const listener of listeners) listener('SIGNED_OUT', null);
        return { error: null };
      },
    },
  };

  return fake;
};

/** Profile row as the database returns it. */
export const profileRow = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  full_name: 'Maria Teste',
  phone: null,
  role: 'client',
  city: 'São Paulo',
  deleted_at: null,
  created_at: '2026-10-01T12:00:00Z',
  ...overrides,
});

export const isEq = (call: TableCall, column: string, value: unknown) =>
  call.filters.some(([op, c, v]) => op === 'eq' && c === column && v === value);
