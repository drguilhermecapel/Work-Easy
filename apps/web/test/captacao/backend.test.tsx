import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { STATIC_PAGES } from '../../components/captacao/content';
import { porta } from '../../copy/trabalho/porta';
import { forgetRideNetwork } from '../../lib/useRideNetwork';
import type { FakeSupabase, TableCall } from '../web/fakeSupabase';
import { expectPageBasics, pageText, renderCaptacao } from './render';

// The rides are part of the site here (surface_rides); what the site is without them is in test/web/sem-mobilidade.test.tsx
vi.mock('../../lib/useRidesShown', () => ({ useRidesShown: () => ({ shown: true, loading: false }) }));
vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const fake = supabase as unknown as FakeSupabase;

// One file per scenario: loadPublicSettings keeps the first answer for the whole session, so the
// values it reads (proposal limit, weekly limit, commission) must not change between the tests here.
let settings: Record<string, unknown>;

const okRows = (data: unknown) => ({ data, error: null });

beforeEach(() => {
  localStorage.clear();
  forgetRideNetwork();
  fake.reset();
  settings = {
    commission_enabled: false,
    commission_bps: 1200,
    escrow_enabled: false,
    pro_price_cents: 6900,
    proposal_limit: 4,
    labor_lock_days_per_week: 3,
    pro_trial_days: 14,
    free_proposals_per_month: 8,
  };
  fake.tables = {
    // Legacy settings must not reintroduce the sales pitch.
    platform_settings: (call: TableCall) => {
      const key = call.filters.find(([op, column]) => op === 'eq' && column === 'key')?.[2];
      if (call.single) return okRows(typeof key === 'string' && key in settings ? { value: settings[key] } : null);
      return okRows(Object.entries(settings).map(([k, value]) => ({ key: k, value })));
    },
  };
});

const PAGES = STATIC_PAGES.map(page => [page.path, page] as const);

describe('acquisition pages with a backend', () => {
  it.each(PAGES)('%s shows its entry, its call to action and an ordered outline, without demo notices', async (_path, page) => {
    const view = renderCaptacao(page.path);
    await expectPageBasics(page, view);
    expect(screen.queryByText(/Nesta versão de demonstração/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Nesta demonstração não há valores reais/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Não foi possível ler esses valores/)).not.toBeInTheDocument();
  });

  it('gives who registered before a way straight back in', async () => {
    renderCaptacao('/para-profissionais');
    expect(await screen.findByRole('link', { name: porta.jaTenho })).toHaveAttribute('href', '/entrar?next=/pro');
  });

  it('explains the new commission model without advertising legacy prices', async () => {
    const view = renderCaptacao('/para-profissionais');
    expect(await screen.findByText(/A cobrança está desativada/)).toBeInTheDocument();
    expect(screen.getByText(/Sem limite mensal. Cada pedido recebe até 4 propostas/)).toBeInTheDocument();
    expect(pageText(view.container)).toMatch(/10% de cada serviço concluído que veio pelo WorkEasy/);
    expect(pageText(view.container)).toMatch(/a cada quinzena/);
    expect(pageText(view.container)).not.toMatch(/plano Pro|teste grátis|R\$|8 propostas/);
  });

  it('prints the number of proposals a request can receive', async () => {
    renderCaptacao('/como-funciona');
    expect(await screen.findByText(/Cada pedido recebe até 4 respostas/)).toBeInTheDocument();
  });

  it('prints the weekly limit of the care line', async () => {
    renderCaptacao('/para-familias');
    const limit = await screen.findByText(/Hoje, o limite é de/);
    expect(limit).toHaveTextContent(/Hoje, o limite é de 3 dias diferentes por semana, de segunda a domingo, com o mesmo cuidador para esta família/);
  });

  it('"Dirigir" says that it is closed until the server says that rides are being taken', async () => {
    let answer: (value: { data: unknown; error: unknown }) => void = () => undefined;
    fake.rpcs.ride_network_open = () => new Promise(resolve => { answer = resolve; }) as never;
    const waiting = renderCaptacao('/para-profissionais');
    // The pre-built page and the first paint say the same
    const card = await screen.findByRole('link', { name: new RegExp(`^${porta.dirigir}`) });
    expect(card).toHaveTextContent(porta.dirigirFechado);
    answer(okRows(false));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(card).toHaveTextContent(porta.dirigirFechado);
    expect(card).toHaveAttribute('href', '/motorista');
    waiting.unmount();

    forgetRideNetwork();
    fake.rpcs.ride_network_open = () => okRows(true);
    renderCaptacao('/para-profissionais');
    expect(await screen.findByText(porta.dirigirDetalhe)).toBeInTheDocument();
    expect(screen.queryByText(porta.dirigirFechado)).not.toBeInTheDocument();
  });

  it('only reads: platform_settings is the one table the pages touch', async () => {
    for (const { path } of STATIC_PAGES) {
      const view = renderCaptacao(path);
      await screen.findByRole('heading', { level: 1 });
      await screen.findAllByRole('link');
      view.unmount();
    }
    // The platform settings are cached after the first read.
    expect(fake.tableCalls.every(call => call.table === 'platform_settings' && !call.single && call.op === 'select')).toBe(true);
    // And one question: whether rides are being taken (the "Dirigir" card)
    expect(fake.rpcCalls).toEqual([{ name: 'ride_network_open', args: undefined }]);
    expect(fake.functionCalls).toEqual([]);
  });
});
