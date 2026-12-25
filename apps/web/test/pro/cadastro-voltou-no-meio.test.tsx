import { Suspense } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import {
  NEIGHBORHOODS, baseTables, ok, policyRow, profileRow, providerRow, ruleError, signInProvider, USER_ID, verificationPlanOf,
  type ProFake, type Result, type TableCall,
} from './fake';
import { kit } from '../../copy/comum/kit';
import { cadastroRapido as t } from '../../copy/trabalho/cadastro';
import { forgetRideNetwork } from '../../lib/useRideNetwork';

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
const NO_NETWORK = (): Result => ({ data: null, error: { name: 'TypeError', message: 'Failed to fetch' } });

let provider: ReturnType<typeof providerRow> | null;
let profile: Record<string, unknown>;
const calls = (name: string) => fake.rpcCalls.filter(c => c.name === name).map(c => c.args);
const kept = () => JSON.parse(localStorage.getItem(DRAFT) ?? 'null')?.value;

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
const question = (name: string) => screen.findByRole('heading', { level: 2, name });
const tap = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const sayWork = async (words = 'faço faxina', option = 'Diarista') => {
  await userEvent.type(await screen.findByLabelText(t.oQue), words);
  await userEvent.click(await screen.findByRole('button', { name: option }));
};
const sayDistrict = async (name = 'Lapa') => {
  await userEvent.type(await screen.findByLabelText(t.onde), name);
  await userEvent.click(await screen.findByRole('button', { name }));
};
const sayName = async (name = 'Joana Lima') => {
  await userEvent.type(await screen.findByLabelText(t.nome), name);
  await tap(kit.next);
};
const sayPhone = async () => userEvent.type(await screen.findByLabelText(t.celular), '11 91234-5678');
const settle = (ms = 200) => act(() => new Promise<void>(resolve => { setTimeout(resolve, ms); }));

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
      // The catalog of the database does not say yet that this one needs a registry
      return ok([policyRow('nutricionista'), policyRow('diarista')].filter(row => wanted.includes(row.occupation_slug as string)));
    },
    provider_occupations: () => ok([]),
    provider_neighborhoods: () => ok([]),
    provider_documents: () => ok([]),
  };
  fake.rpcs.ride_network_open = () => ok(false);
  fake.rpcs.my_worker_waitlist = () => ok(null);
  fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(['documento_selfie'], [], true));
});

describe('going back while the registration is being created', () => {
  it('a name corrected meanwhile stays when the creation fails', async () => {
    let answer!: (result: Result) => void;
    fake.rpcs.start_provider = () => new Promise<Result>(resolve => { answer = resolve; }) as never;
    visit();
    await sayWork();
    await sayDistrict();
    await sayName('Joana Lma');
    await sayPhone();
    await tap(t.criar);
    await waitFor(() => expect(calls('start_provider')).toHaveLength(1));
    await tap('Voltar do celular');
    const field = await screen.findByLabelText(t.nome);
    await userEvent.clear(field);
    await userEvent.type(field, 'Joana Lima');
    await act(async () => answer(NO_NETWORK()));
    await settle();
    expect(screen.getByLabelText(t.nome)).toHaveValue('Joana Lima');
  });

  it('an occupation changed meanwhile stays when the database refuses the first one for its registry', async () => {
    let answer!: (result: Result) => void;
    fake.rpcs.start_provider = () => new Promise<Result>(resolve => { answer = resolve; }) as never;
    visit();
    await sayWork('nutricionista', 'Nutricionista');
    await sayDistrict();
    await sayName();
    await sayPhone();
    await tap(t.criar);
    await waitFor(() => expect(calls('start_provider')).toHaveLength(1));
    await tap('Voltar do celular');
    await question(t.nome);
    await tap('Voltar do celular');
    await question(t.onde);
    await tap('Voltar do celular');
    const field = await screen.findByLabelText(t.oQue);
    await userEvent.clear(field);
    await userEvent.type(field, 'faço faxina');
    await userEvent.click(await screen.findByRole('button', { name: 'Diarista' }));
    await settle();
    await act(async () => answer(ruleError('registry_required')));
    await settle();
    expect(kept()?.occupationSlug).toBe('diarista');
  });
});

describe('refused for the registry', () => {
  const refusedAtTheEnd = async () => {
    fake.rpcs.start_provider = args => {
      if (args?.p_occupation === 'nutricionista' && !args?.p_registry_number) return ruleError('registry_required');
      provider = providerRow({ status: 'draft', display_name: args?.p_display_name, slug: 'joana-lima' });
      return ok({ provider_id: USER_ID, slug: 'joana-lima', created: true });
    };
    visit();
    await sayWork('nutricionista', 'Nutricionista');
    await sayDistrict();
    await sayName();
    await sayPhone();
    await tap(t.criar);
    await question(t.registro);
  };

  it('"Voltar" and another occupation end the registration without the registry', async () => {
    await refusedAtTheEnd();
    await tap(kit.back);
    const field = await screen.findByLabelText(t.oQue);
    await userEvent.clear(field);
    await userEvent.type(field, 'faço faxina');
    await userEvent.click(await screen.findByRole('button', { name: 'Diarista' }));
    await question(t.onde);
    for (const next of [t.nome, t.celular]) {
      await tap(kit.next);
      await question(next);
    }
    await tap(t.criar);
    await waitFor(() => expect(calls('start_provider')).toHaveLength(2));
    expect(calls('start_provider')[1]).toMatchObject({ p_occupation: 'diarista', p_registry_number: null });
  });
});
