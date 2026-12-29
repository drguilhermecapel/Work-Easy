// Extends the shared Supabase stand-in (test/web/fakeSupabase.ts) with what the
// Pro area needs: Storage, ready-made table handlers for a signed-in provider
// and builders for database and Edge Function failures. Imports no app code, so
// the vi.mock factory of lib/supabase can load it.
import { CONSENT_VERSIONS } from '../../config/legal';
import { createFakeSupabase, profileRow, type FakeSupabase, type Result, type TableCall, type TableHandler } from '../web/fakeSupabase';

export { isEq, profileRow } from '../web/fakeSupabase';
export type { FakeSupabase, Result, TableCall, TableHandler };

export interface Upload {
  bucket: string;
  path: string;
  file: unknown;
  options: unknown;
}

export interface ProFake extends FakeSupabase {
  uploads: Upload[];
  removed: Array<{ bucket: string; paths: string[] }>;
  /** Set to make the next uploads fail. */
  uploadError: unknown;
  /** Object names in the folder that the storage list answers with. */
  folder: string[];
  storage: {
    from: (bucket: string) => {
      upload: (path: string, file: unknown, options?: unknown) => Promise<{ data: unknown; error: unknown }>;
      remove: (paths: string[]) => Promise<{ data: unknown; error: unknown }>;
      list: (folder: string, options?: unknown) => Promise<{ data: Array<{ name: string }> | null; error: unknown }>;
    };
  };
}

/** public.resend_quote (20261229050000): back to a draft with the new offer, and sent, in one step. */
export const resendQuote = (quotes: TableHandler, args: Record<string, unknown> | undefined): Result => {
  const { p_quote, ...rest } = args as Record<string, unknown>;
  const change = (payload: unknown) =>
    quotes({ table: 'quotes', op: 'update', payload, filters: [['eq', 'id', p_quote]] } as unknown as TableCall) as Result;
  const columns = Object.fromEntries(Object.entries(rest).map(([name, value]) => [name === 'p_provider_client' ? 'provider_client_id' : name.slice(2), value]));
  const draft = change({ ...columns, status: 'draft' });
  return draft.error ? draft : change({ status: 'sent' });
};

export const createProFake = (): ProFake => {
  const base = createFakeSupabase();
  const fake = base as ProFake;
  fake.uploads = [];
  fake.removed = [];
  fake.uploadError = null;
  fake.folder = [];
  fake.storage = {
    from: bucket => ({
      async upload(path, file, options) {
        if (fake.uploadError) return { data: null, error: fake.uploadError };
        fake.uploads.push({ bucket, path, file, options });
        return { data: { path }, error: null };
      },
      async remove(paths) {
        fake.removed.push({ bucket, paths });
        return { data: [], error: null };
      },
      async list() {
        return { data: fake.folder.map(name => ({ name })), error: null };
      },
    }),
  };
  const baseReset = base.reset;
  fake.reset = () => {
    baseReset();
    fake.rpcs.service_commission_options = () => ok([]);
    fake.rpcs.compute_platform_fee = () => ok(0);
    fake.rpcs.resend_quote = args => resendQuote(fake.tables.quotes, args);
    fake.uploads = [];
    fake.removed = [];
    fake.uploadError = null;
    fake.folder = [];
  };
  return fake;
};

export const USER_ID = 'prov-1';

export const ok = (data: unknown): Result => ({ data, error: null });

/** The database raises a rule as `raise exception 'labor_lock'` (errcode P0001): PostgREST returns it as the message. */
export const ruleError = (code: string, details?: string): Result => ({
  data: null,
  error: { code: 'P0001', message: code, details: details ?? null, hint: null },
});

/** private.guard_quote: while the client has it, the offer of a quote does not change. It goes back to a draft first. */
export const refusesQuoteChange = (quote: Record<string, unknown> | undefined, change: Record<string, unknown>): boolean =>
  quote?.status === 'sent' &&
  (change.status ?? 'sent') === 'sent' &&
  ['title', 'items', 'valid_until', 'notes'].some(column => column in change && JSON.stringify(change[column]) !== JSON.stringify(quote[column]));

/** An Edge Function answered { ok: false, error } with an HTTP error status. */
export const functionError = (status: number, code: string, message = 'Erro'): Result => ({
  data: null,
  error: {
    name: 'FunctionsHttpError',
    message: 'Edge Function returned a non-2xx status code',
    context: new Response(JSON.stringify({ ok: false, error: { code, message } }), { status, headers: { 'Content-Type': 'application/json' } }),
  },
});

/** An Edge Function answered { ok: true, data }. */
export const functionData = (data: unknown): Result => ok({ ok: true, data });

export const providerRow = (overrides: Record<string, unknown> = {}) => ({
  id: USER_ID,
  display_name: 'Ana Souza',
  slug: 'ana-souza',
  bio: null,
  avatar_path: null,
  status: 'approved',
  plan: 'free',
  base_neighborhood_id: 'nb-lapa',
  accepts_platform_requests: true,
  created_at: '2026-10-01T12:00:00Z',
  ...overrides,
});

export const acceptedConsents = (userId = USER_ID) =>
  (['terms', 'privacy', 'age_declaration'] as const).map(purpose => ({
    id: `c-${purpose}`,
    user_id: userId,
    purpose,
    version: CONSENT_VERSIONS[purpose],
    granted: true,
    at: '2026-10-01T10:00:00Z',
  }));

/** The account already agreed to send text to the AI service (components/AiConsent.tsx). */
export const aiConsent = (userId = USER_ID) => ({
  id: 'c-ai_assist',
  user_id: userId,
  purpose: 'ai_assist' as const,
  version: CONSENT_VERSIONS.ai_assist,
  granted: true,
  at: '2026-11-24T10:00:00Z',
});

export const occupationRow = (slug: string, overrides: Record<string, unknown> = {}) => ({
  occupation_slug: slug,
  is_primary: true,
  registry_number: null,
  registry_uf: null,
  registry_status: 'not_required',
  approved: true,
  ...overrides,
});

export const policyRow = (slug: string, overrides: Record<string, unknown> = {}) => ({
  occupation_slug: slug,
  regulated: false,
  regulator_body: '',
  registry_name: '',
  verification: ['documento_selfie', 'cadastro_fiscal'],
  price_units: ['dia'],
  labor_lock: false,
  ...overrides,
});

export const NEIGHBORHOODS = [
  { id: 'nb-lapa', city: 'São Paulo', name: 'Lapa', slug: 'lapa', zone: 'Oeste' },
  { id: 'nb-pinheiros', city: 'São Paulo', name: 'Pinheiros', slug: 'pinheiros', zone: 'Oeste' },
  { id: 'nb-santana', city: 'São Paulo', name: 'Santana', slug: 'santana', zone: 'Norte' },
];

export interface ProTables {
  /** null = the user is not a provider yet. */
  provider: ReturnType<typeof providerRow> | null;
}

/**
 * Handlers for the reads every Pro screen makes (profile, provider, consents,
 * policies, neighborhoods). A test overrides or adds the tables it exercises.
 */
export const baseTables = ({ provider }: ProTables): Record<string, TableHandler> => ({
  profiles: () => ({ data: profileRow(USER_ID, { role: provider ? 'provider' : 'client' }), error: null }),
  providers: () => ok(provider),
  consents: (call: TableCall) =>
    call.op === 'insert' ? ok({ id: 'c-new', at: '2026-10-22T12:00:00Z', ...(call.payload as object) }) : ok(acceptedConsents()),
  neighborhoods: call => {
    const id = call.filters.find(filter => filter[1] === 'id')?.[2];
    return ok(id === undefined ? NEIGHBORHOODS : NEIGHBORHOODS.find(item => item.id === id) ?? null);
  },
});

export const signInProvider = (fake: FakeSupabase): void => {
  fake.session = { access_token: 'test-token', user: { id: USER_ID, email: 'ana@example.com' } };
};

/**
 * What provider_verification_plan answers for one occupation, from its policy and the documents stored: the same
 * stages and halves as 20261221230001_progressive_verification.sql.
 */
export const verificationPlanOf = (verification: string[], documents: Array<Record<string, unknown>>, progressive: boolean) => {
  const stage = (step: string) =>
    !progressive || step === 'documento_selfie' ? 'entrada' : step === 'cadastro_fiscal' ? 'repasse' : 'aprovacao';
  const stateOf = (step: string, part?: string) => {
    const own = documents.filter(doc => doc.step === step && (!part || !doc.part || doc.part === part));
    const state = ['accepted', 'submitted', 'rejected'].find(status => own.some(doc => doc.status === status)) ?? 'missing';
    return { state, rejection_reason: state === 'rejected' ? own.find(doc => doc.status === 'rejected')?.rejection_reason ?? null : null };
  };
  const steps = verification.map(step => {
    const parts = step === 'documento_selfie' ? ['documento', 'selfie'].map(part => ({ part, ...stateOf(step, part) })) : [];
    const whole = ['rejected', 'missing', 'submitted', 'accepted'].map(state => parts.find(part => part.state === state)).find(Boolean);
    const { state, rejection_reason } = whole ?? stateOf(step);
    return { step, stage: stage(step), state: stage(step) === 'repasse' ? 'missing' : state, rejection_reason, occupations: [], parts };
  });
  return { progressive, steps: steps.sort((a, b) => ['entrada', 'aprovacao', 'repasse'].indexOf(a.stage) - ['entrada', 'aprovacao', 'repasse'].indexOf(b.stage)) };
};
