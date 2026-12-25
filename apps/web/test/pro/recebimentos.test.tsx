import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ERROR_MESSAGES } from '../../lib/errors';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { baseTables, functionData, functionError, ok, providerRow, signInProvider, type ProFake } from './fake';
import { onOldScreens } from '../fixtures/telasAntigas';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

let provider: ReturnType<typeof providerRow>;
let subscription: Record<string, unknown> | null;
let account: string | null;
let accountCreatedAt: string;

beforeEach(() => {
  fake.reset();
  signInProvider(fake);
  provider = providerRow({ plan: 'free' });
  subscription = null;
  account = null;
  accountCreatedAt = new Date().toISOString();
  fake.tables = {
    ...baseTables({ provider }),
    providers: () => ok(provider),
    subscriptions: () => ok(subscription),
    provider_payment_accounts: () => ok(account ? { status: account, created_at: accountCreatedAt } : null),
    platform_settings: () => ok([]),
  };
});

const VALID_CPF = '529.982.247-25';

onOldScreens();

describe('/pro/recebimentos: conditions', () => {
  it('requires explicit acceptance of a version without enabling sales', async () => {
    let accepted = false;
    fake.rpcs.service_commission_options = () => ok([{
      occupation_slug: 'diarista', version: 'r1', charging_enabled: true, terms_reference: 'https://terms.example.test/r1',
      accepted_at: accepted ? '2026-11-27T14:00:00Z' : null, applies_from: accepted ? '2026-11-27T14:00:00Z' : null,
    }]);
    fake.rpcs.accept_service_commission = () => { accepted = true; return ok('2026-11-27T14:00:00Z'); };
    renderPro('/pro/recebimentos');
    expect(await screen.findByRole('link', { name: /condições da versão r1/ })).toHaveAttribute('href', 'https://terms.example.test/r1');
    await userEvent.click(screen.getByRole('button', { name: 'Revisar aceite' }));
    expect(accepted).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Aceitar a política de 10%' }));
    expect(await screen.findByText(/Política aceita/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Assinar o Pro' })).not.toBeInTheDocument());
    expect(fake.rpcCalls).toContainEqual({ name: 'accept_service_commission', args: { p_occupation: 'diarista', p_version: 'r1' } });
  });

  it('explains eligible recurring charges without implying the policy is live', async () => {
    renderPro('/pro/recebimentos');
    expect(await screen.findByText(/Nenhuma ocupação sua tem uma política de comissão disponível/)).toBeInTheDocument();
    expect(screen.getByText('10% por serviço ou plantão')).toBeInTheDocument();
    expect(screen.getByText('R$ 90,00')).toBeInTheDocument();
    expect(screen.getByText(/Não há comissão sobre clientes próprios/)).toBeInTheDocument();
    expect(screen.queryByText(/assinatura|teste grátis|plano Pro/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Revisar aceite' })).not.toBeInTheDocument();
    expect(fake.rpcCalls.map(call => call.name)).not.toContain('service_pro_sales_allowed');
  });

  it('preserves the accepted terms if charging is paused', async () => {
    fake.rpcs.service_commission_options = () => ok([{
      occupation_slug: 'diarista', version: 'r2', charging_enabled: false, terms_reference: 'https://terms.example.test/r2',
      accepted_at: '2026-11-27T14:00:00Z', applies_from: '2026-11-27T14:00:00Z',
    }]);
    renderPro('/pro/recebimentos');
    expect(await screen.findByText(/A cobrança desta versão está desativada/)).toBeInTheDocument();
    expect(screen.getByText(/Política aceita/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Revisar aceite' })).not.toBeInTheDocument();
  });

  it('cancels an existing renewal after confirmation and respects its paid period', async () => {
    provider = providerRow({ plan: 'pro' });
    subscription = { plan: 'pro', status: 'active', current_period_end: '2030-02-10T02:59:59Z', canceled_at: null };
    fake.functionsHandlers['subscriptions-manage'] = () => functionData({ status: 'canceled', plan: 'pro', pro_until: '2030-02-10T02:59:59Z' });
    const user = userEvent.setup();
    renderPro('/pro/recebimentos');

    expect(await screen.findByText(/Período vigente até 09\/02\/2030/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelar renovação' }));
    expect(fake.functionCalls).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Sim, cancelar' }));

    expect(await screen.findByText(/Renovação cancelada\. O período já pago segue até 09\/02\/2030/)).toBeInTheDocument();
    expect(fake.functionCalls).toEqual([{ name: 'subscriptions-manage', body: { action: 'cancel' } }]);
  });

  it('refreshes the receiving status on request', async () => {
    renderPro('/pro/recebimentos');
    expect(await screen.findByRole('form', { name: 'Ativar recebimento' })).toBeInTheDocument();
    account = 'active';
    await userEvent.click(screen.getByRole('button', { name: 'Atualizar situação' }));
    expect(await screen.findByText(/Recebimento ativo/)).toBeInTheDocument();
  });
});

describe('/pro/recebimentos: receiving account', () => {
  const fill = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.type(await screen.findByLabelText('E-mail'), 'ana@example.com');
    await user.type(screen.getByLabelText('CPF ou CNPJ'), VALID_CPF);
    fireEvent.change(await screen.findByLabelText('Data de nascimento'), { target: { value: '1990-05-20' } });
    await user.type(screen.getByLabelText('Celular com DDD'), '(11) 98765-4321');
    await user.type(screen.getByLabelText('Renda ou faturamento mensal (R$)'), '3.500,00');
    await user.type(screen.getByLabelText('CEP'), '01310-100');
    await user.type(screen.getByLabelText('Rua ou avenida'), 'Avenida Paulista');
    await user.type(screen.getByLabelText('Número'), '1000');
    await user.type(screen.getByLabelText('Bairro'), 'Bela Vista');
  };

  it('creates the Asaas account with the tax data, asking for the birth date of a person', async () => {
    fake.functionsHandlers['asaas-onboard'] = () => functionData({ account_id: 'acc', wallet_id: 'w', status: 'active', own_charges_enabled: true });
    const user = userEvent.setup();
    renderPro('/pro/recebimentos');
    await fill(user);
    expect(screen.queryByLabelText('Tipo da empresa')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ativar recebimento' }));

    expect(await screen.findByText('Recebimento ativado.')).toBeInTheDocument();
    expect(fake.functionCalls).toEqual([
      {
        name: 'asaas-onboard',
        body: {
          name: 'Ana Souza',
          email: 'ana@example.com',
          cpf_cnpj: '52998224725',
          mobile_phone: '+5511987654321',
          income_value_cents: 350000,
          address: 'Avenida Paulista',
          address_number: '1000',
          province: 'Bela Vista',
          postal_code: '01310100',
          birth_date: '1990-05-20',
        },
      },
    ]);
  });

  it('asks for the company type instead when the document is a CNPJ', async () => {
    const user = userEvent.setup();
    renderPro('/pro/recebimentos');
    await user.type(await screen.findByLabelText('CPF ou CNPJ'), '11.222.333/0001-81');
    expect(await screen.findByLabelText('Tipo da empresa')).toBeInTheDocument();
    expect(screen.queryByLabelText('Data de nascimento')).not.toBeInTheDocument();
  });

  it('says it depends on configuration when the server has no Asaas account set up', async () => {
    fake.functionsHandlers['asaas-onboard'] = () => functionError(503, 'payments_not_configured');
    const user = userEvent.setup();
    renderPro('/pro/recebimentos');
    await fill(user);
    await user.click(screen.getByRole('button', { name: 'Ativar recebimento' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(ERROR_MESSAGES.not_configured);
  });

  it('checks the income before calling the function', async () => {
    const user = userEvent.setup();
    renderPro('/pro/recebimentos');
    await fill(user);
    await user.clear(screen.getByLabelText('Renda ou faturamento mensal (R$)'));
    await user.click(screen.getByRole('button', { name: 'Ativar recebimento' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Informe a renda ou o faturamento mensal em reais');
    expect(fake.functionCalls).toEqual([]);
  });

  it('lets the provider send the form again when the activation stayed in "creating" for over 5 minutes', async () => {
    account = 'creating';
    accountCreatedAt = new Date(Date.now() - 6 * 60 * 1000).toISOString();
    renderPro('/pro/recebimentos');
    expect(await screen.findByText(/A ativação anterior não terminou/)).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Ativar recebimento' })).toBeInTheDocument();
    expect(screen.queryByText(/Ativação em andamento/)).not.toBeInTheDocument();
  });

  it('keeps asking to wait while a recent "creating" reservation may still be running', async () => {
    account = 'creating';
    accountCreatedAt = new Date(Date.now() - 60 * 1000).toISOString();
    renderPro('/pro/recebimentos');
    expect(await screen.findByText(/Ativação em andamento/)).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Ativar recebimento' })).not.toBeInTheDocument();
  });

  it.each([
    ['active', /Recebimento ativo/],
    ['creating', /Ativação em andamento/],
    ['key_not_stored', /ativação não foi concluída\. Fale com o suporte/],
  ])('shows the account state %s instead of the form', async (status, text) => {
    account = status;
    renderPro('/pro/recebimentos');
    expect(await screen.findByText(text)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Ativar recebimento' })).not.toBeInTheDocument());
    const section = screen.getByRole('heading', { name: 'Recebimento dos clientes' }).closest('section') as HTMLElement;
    expect(within(section).queryByLabelText('CPF ou CNPJ')).not.toBeInTheDocument();
  });
});
