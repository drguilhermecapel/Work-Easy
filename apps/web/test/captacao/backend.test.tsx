import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { STATIC_PAGES } from '../../components/captacao/content';
import type { FakeSupabase, TableCall } from '../web/fakeSupabase';
import { expectPageBasics, pageText, renderCaptacao } from './render';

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

  it('explains the new commission model without advertising legacy prices', async () => {
    const view = renderCaptacao('/para-profissionais');
    expect(await screen.findByText(/A cobrança está desativada/)).toBeInTheDocument();
    expect(screen.getByText(/Sem limite mensal. Cada pedido recebe até 4 propostas/)).toBeInTheDocument();
    expect(pageText(view.container)).toMatch(/desconta 10% de cada serviço ou plantão/);
    expect(pageText(view.container)).not.toMatch(/plano Pro|teste grátis|R\$|8 propostas/);
  });

  it('prints the number of proposals a request can receive', async () => {
    renderCaptacao('/como-funciona');
    expect(await screen.findByText(/Cada pedido recebe até 4 propostas/)).toBeInTheDocument();
  });

  it('prints the weekly limit of the care line', async () => {
    renderCaptacao('/para-familias');
    const limit = await screen.findByText(/Hoje, o limite é de/);
    expect(limit).toHaveTextContent(/Hoje, o limite é de 3 dias diferentes por semana, de segunda a domingo, com o mesmo cuidador para esta família/);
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
    expect(fake.rpcCalls).toEqual([]);
    expect(fake.functionCalls).toEqual([]);
  });
});
