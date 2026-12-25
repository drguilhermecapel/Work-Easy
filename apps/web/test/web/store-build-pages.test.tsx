import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { ganhos } from '../../copy/trabalho/ganhos';
import { onOldScreens } from '../fixtures/telasAntigas';
import { baseTables, ok, providerRow, signInProvider, type ProFake } from '../pro/fake';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('../pro/fake');
  return { supabase: createProFake(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('../pro/render');
const fake = supabase as unknown as ProFake;

beforeEach(() => {
  fake.reset();
  signInProvider(fake);
  const provider = providerRow({ plan: 'free' });
  fake.tables = {
    ...baseTables({ provider }),
    providers: () => ok(provider),
    subscriptions: () => ok(null),
    provider_payment_accounts: () => ok(null),
    platform_settings: (call: { filters: Array<[string, string, unknown]> }) =>
      call.filters.find(([, column]) => column === 'key')?.[2] === 'pro_price_cents' ? ok({ value: 4900 }) : ok([]),
  };
});
afterEach(() => {
  vi.unstubAllEnvs();
  sessionStorage.clear();
});

describe.each(['', 'android', 'ios'])('professional tools, store=%s', store => {
  beforeEach(() => vi.stubEnv('VITE_STORE_BUILD', store));

  it('redirects the old link to the earnings, without any subscription options', async () => {
    renderPro('/pro/assinatura');
    expect(await screen.findByRole('heading', { level: 1, name: ganhos.titulo })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: ganhos.titulo })).toHaveAttribute('aria-current', 'page');
    expect(screen.queryByRole('button', { name: /Assinar/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/por mês|Abrir a fatura|Forma de pagamento da assinatura/)).not.toBeInTheDocument();
    expect(fake.functionCalls).toEqual([]);
  });

  it('opens the earnings from the first page of who works without advertising a plan', async () => {
    renderPro('/pro');
    expect(await screen.findByRole('link', { name: ganhos.titulo })).toHaveAttribute('href', '/pro/ganhos');
    expect(screen.queryByRole('link', { name: /plano Pro/ })).not.toBeInTheDocument();
  });

  describe('on the screens from before DD237', () => {
    onOldScreens();

    it('redirects the old link to payouts, without any subscription options', async () => {
      renderPro('/pro/assinatura');
      expect(await screen.findByRole('heading', { name: 'Recebimentos e comissões' })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'Recebimentos' })).toHaveAttribute('aria-current', 'page');
      expect(screen.queryByRole('button', { name: /Assinar/ })).not.toBeInTheDocument();
      expect(screen.queryByText(/por mês|Abrir a fatura|Forma de pagamento da assinatura/)).not.toBeInTheDocument();
      expect(fake.functionCalls).toEqual([]);
    });

    it('opens payouts from the provider panel without advertising a plan', async () => {
      renderPro('/pro');
      expect(await screen.findByRole('link', { name: 'Recebimentos e comissões' })).toHaveAttribute('href', '/pro/recebimentos');
      expect(screen.queryByRole('link', { name: /Conhecer o plano Pro/ })).not.toBeInTheDocument();
    });
  });
});
