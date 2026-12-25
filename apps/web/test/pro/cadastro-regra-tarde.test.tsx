import { Suspense } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  NEIGHBORHOODS, baseTables, ok, policyRow, profileRow, providerRow, ruleError, signInProvider, USER_ID, verificationPlanOf,
  type ProFake, type Result, type TableCall,
} from './fake';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import { documentos } from '../../copy/trabalho/documentos';
import { forgetRideNetwork } from '../../lib/useRideNetwork';
import { EMPTY_WORKER, type WorkerDraft } from '../../pages/pro/cadastroRapidoModel';

const state = vi.hoisted(() => ({ journey: 'opt_in' as 'off' | 'opt_in' | 'on', pilot: [] as string[], featured: [] as string[] }));
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({
        ...original.DEFAULT_SETTINGS,
        pilotNeighborhoods: state.pilot,
        featuredOccupations: state.featured,
        uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, trabalho: state.journey },
      }),
  };
});
const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { proRoutes } = await import('../../pages/pro/routes');
const { default: Entrar } = await import('../../pages/conta/Entrar');
const fake = supabase as unknown as ProFake;

const DRAFT = 'workeasy:rascunho:cadastro-trabalho';
const NUTRITION = policyRow('nutricionista', { regulated: true, registry_name: 'CRN', verification: ['documento_selfie', 'registro_profissional'] });

let provider: ReturnType<typeof providerRow> | null;
let profile: Record<string, unknown>;
const calls = (name: string) => fake.rpcCalls.filter(c => c.name === name).map(c => c.args);

const Phone = () => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <p data-testid="where">{`${pathname}${search}`}</p>
      <button type="button" onClick={() => navigate(-1)}>Voltar do celular</button>
    </>
  );
};
const visit = (address = '/pro/cadastro', entry: object | null = null) => {
  const [pathname, search = ''] = address.split('?');
  return render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/antes', { pathname, search: search && `?${search}`, state: entry }]} initialIndex={1}>
        <Phone />
        <Suspense fallback={<p>Carregando…</p>}>
          <Routes>
            {proRoutes}
            <Route path="/entrar" element={<Entrar />} />
            <Route path="*" element={null} />
          </Routes>
        </Suspense>
      </MemoryRouter>
    </AuthProvider>,
  );
};
const keep = (answers: Partial<WorkerDraft>, question = 'celular') => {
  localStorage.setItem(DRAFT, JSON.stringify({ savedAt: Date.now(), value: { ...EMPTY_WORKER, ...answers } }));
  localStorage.setItem(`${DRAFT}:passo`, JSON.stringify({ savedAt: Date.now(), value: question }));
};
const ANSWERS = { name: 'Joana Lima', phone: '11 91234-5678', occupationSlug: 'nutricionista', registryNumber: '123456', registryUf: 'SP', neighborhoodId: 'nb-lapa' };
const question = (name: string) => screen.findByRole('heading', { level: 2, name });
const firstDocument = () => screen.findByRole('heading', { name: documentos.partes.documento.titulo });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('we-ui-2', 'nova');
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ trabalho: 'opt_in' }));
  state.journey = 'opt_in';
  state.pilot = [];
  state.featured = [];
  forgetRideNetwork();
  provider = null;
  profile = profileRow(USER_ID, { role: 'client', full_name: null, phone: null });
  fake.reset();
  signInProvider(fake);
  fake.tables = {
    ...baseTables({ provider: null }),
    profiles: (call: TableCall) => {
      if (call.op === 'update') profile = { ...profile, ...(call.payload as object) };
      return ok(profile);
    },
    providers: () => ok(provider),
    neighborhoods: () => ok(NEIGHBORHOODS),
    occupation_policies: (call: TableCall) => {
      const wanted = (call.filters.find(([op]) => op === 'in')?.[2] ?? []) as string[];
      return ok([NUTRITION, policyRow('diarista')].filter(row => wanted.includes(row.occupation_slug as string)));
    },
    provider_occupations: () => ok([]),
    provider_neighborhoods: () => ok([]),
    provider_documents: () => ok([]),
  };
  fake.rpcs.ride_network_open = () => ok(false);
  fake.rpcs.my_worker_waitlist = () => ok(null);
  fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(['documento_selfie'], [], true));
  // The database: a regulated occupation is refused without its registry (private.apply_registry_rule)
  fake.rpcs.start_provider = args => {
    if (args?.p_occupation === 'nutricionista' && !args?.p_registry_number) return ruleError('registry_required');
    provider = providerRow({ status: 'draft', display_name: args?.p_display_name, slug: 'joana-lima' });
    return ok({ provider_id: USER_ID, slug: 'joana-lima', created: true });
  };
});

describe('the registry was typed before, and its rule arrives late after a reload', () => {
  it('the tap on "Criar meu cadastro" creates it, or says why not', async () => {
    let arrive!: () => void;
    fake.tables.occupation_policies = () => new Promise<Result>(resolve => { arrive = () => resolve(ok([NUTRITION])); }) as never;
    keep(ANSWERS);
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      visit();
      await waitFor(() => expect(arrive).toBeDefined());
      await act(() => vi.advanceTimersByTimeAsync(4200));
      await question(t.celular);
      await act(async () => arrive());
      await act(() => vi.advanceTimersByTimeAsync(300));
      await user.click(screen.getByRole('button', { name: t.criar }));
      await waitFor(() => expect(calls('start_provider')).toHaveLength(1));
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(calls('start_provider')[0]).toMatchObject({ p_registry_number: '123456', p_registry_uf: 'SP' });
    } finally {
      vi.useRealTimers();
    }
  });

  it('back from the sign-in, with the rule after the wait', async () => {
    let arrive!: () => void;
    fake.tables.occupation_policies = () => new Promise<Result>(resolve => { arrive = () => resolve(ok([NUTRITION])); }) as never;
    keep({ ...ANSWERS, signingIn: true });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      visit('/pro/cadastro', { entrou: true });
      await waitFor(() => expect(arrive).toBeDefined());
      await act(() => vi.advanceTimersByTimeAsync(4200));
      await waitFor(() => expect(calls('start_provider')).toHaveLength(1));
      await act(async () => arrive());
      await act(() => vi.advanceTimersByTimeAsync(1000));
      expect(await firstDocument()).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });
});
