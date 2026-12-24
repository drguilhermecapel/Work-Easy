import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expectAccessibleScreen } from '../a11y/contract';
import { baseTables, functionData, functionError, ok, profileRow, providerRow, signInProvider, USER_ID, type ProFake } from './fake';

let journey: 'opt_in' | 'off' = 'opt_in';
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, trabalho: journey } }) };
});
const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

// Plan QT-11: the earnings and the receiving account, asked only when there is money to come.

type Row = Record<string, unknown>;
const job = (overrides: Row = {}) => ({
  id: 'b1', client_id: null, provider_client_id: null, occupation_slug: 'diarista', period: '[2099-01-15T12:00:00Z,2099-01-15T16:00:00Z)',
  price_cents: 18000, status: 'accepted', origin: 'platform', platform_fee_cents: 0, notes: null, canceled_reason: null, created_at: '2030-01-01T12:00:00Z', ...overrides,
});
let provider: Row;
let profile: Row;
let bookings: Row[];
let payments: Row[];
let account: Row | null;

beforeEach(() => {
  journey = 'opt_in';
  localStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ trabalho: 'opt_in' }));
  fake.reset();
  signInProvider(fake);
  provider = providerRow();
  profile = profileRow(USER_ID, { role: 'provider', full_name: 'Ana Maria Souza', phone: '+5511987654321' });
  bookings = [];
  payments = [];
  account = null;
  fake.tables = {
    ...baseTables({ provider: providerRow() }),
    providers: () => ok(provider),
    profiles: () => ok(profile),
    bookings: () => ok(bookings),
    payments: () => ok(payments),
    provider_clients: () => ok([]),
    provider_payment_accounts: () => ok(account),
    subscriptions: () => ok(null),
    quotes: () => ok([]),
  };
});

const heading = () => screen.findByRole('heading', { level: 1, name: 'Ganhos' });
const offer = () => screen.queryByRole('heading', { name: 'Diga onde você quer receber' });

describe('earnings', () => {
  it('shows for each job what was charged and what is left for the person', async () => {
    account = { status: 'active', created_at: '2030-01-01T12:00:00Z' };
    bookings = [job({ status: 'completed' })];
    payments = [{ id: 'p1', booking_id: 'b1', quote_id: null, amount_cents: 18000, platform_fee_cents: 1800, status: 'received', received_at: new Date().toISOString(), created_at: '2030-01-02T12:00:00Z' }];
    renderPro('/pro/ganhos');
    await heading();
    const line = within((await screen.findByRole('heading', { level: 3, name: /Diarista/ })).closest('li') as HTMLElement);
    expect(line.getByText(/Você recebe R\$\s162,00/)).toBeInTheDocument();
    expect(line.getByText(/Cobrado do cliente: R\$\s180,00/)).toBeInTheDocument();
    expect(line.getByText(/Comissão do WorkEasy: R\$\s18,00/)).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Ganhos' })).getByText(/^R\$\s162,00$/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/retenç|Liberado/i);
    expect(offer()).toBeNull();
    expectAccessibleScreen();
  });

  it('asks nothing before the approval, even on the direct link', async () => {
    provider = providerRow({ status: 'pending_review' });
    renderPro('/pro/recebimentos#recebimento');
    await heading();
    expect(await screen.findByText(/Quando o seu cadastro for aprovado/)).toBeInTheDocument();
    expect(offer()).toBeNull();
    expect(screen.queryByLabelText('CPF ou CNPJ')).not.toBeInTheDocument();
  });

  it('only explains to who is approved and has nothing to receive', async () => {
    renderPro('/pro/ganhos');
    await heading();
    expect(await screen.findByText(/pedimos aqui os dados para receber/)).toBeInTheDocument();
    expect(offer()).toBeNull();
  });

  it('sends to the person when the account needs the team', async () => {
    account = { status: 'key_not_stored', created_at: '2030-01-01T12:00:00Z' };
    renderPro('/pro/ganhos');
    expect(await screen.findByRole('link', { name: 'Falar com uma pessoa' })).toHaveAttribute('href');
  });

  it('keeps the acceptance of the commission in sight', async () => {
    let accepted: string | null = null;
    fake.rpcs.service_commission_options = () => ok([{ occupation_slug: 'diarista', version: 'r1', charging_enabled: true, terms_reference: 'https://terms.example.test/r1', accepted_at: accepted, applies_from: accepted }]);
    fake.rpcs.accept_service_commission = () => { accepted = '2030-01-01T12:00:00Z'; return ok(accepted); };
    renderPro('/pro/ganhos');
    await userEvent.click(await screen.findByRole('button', { name: 'Revisar e aceitar' }));
    expect(accepted).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Sim, aceitar os 10%' }));
    expect(await screen.findByText(/Você aceitou/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Condições da comissão' })).not.toBeInTheDocument();
  });

  it('gives the old screen with the switch off', async () => {
    journey = 'off';
    localStorage.clear();
    renderPro('/pro/ganhos');
    expect(await screen.findByRole('heading', { level: 1, name: 'Recebimentos e comissões' })).toBeInTheDocument();
  });
});

describe('where to receive', () => {
  const next = () => userEvent.click(screen.getByRole('button', { name: 'Continuar' }));
  const address = async () => {
    await userEvent.type(await screen.findByLabelText('CEP'), '05000-000');
    await userEvent.type(screen.getByLabelText('Rua ou avenida'), 'Rua A');
    await userEvent.type(screen.getByLabelText('Número'), '10');
    await userEvent.type(screen.getByLabelText('Bairro'), 'Lapa');
    await next();
  };

  it('sends the same data as before, with name, e-mail and phone of the account', async () => {
    bookings = [job()];
    fake.functionsHandlers['asaas-onboard'] = () => { account = { status: 'active', created_at: new Date().toISOString() }; return functionData({ status: 'active', own_charges_enabled: true }); };
    renderPro('/pro/ganhos');
    await userEvent.click(await screen.findByRole('button', { name: 'Começar' }));
    expect(screen.getByText('Ana Maria Souza')).toBeInTheDocument();
    expectAccessibleScreen();
    await userEvent.type(screen.getByLabelText('CPF ou CNPJ'), '111.111.111-11');
    expect(screen.getByRole('alert')).toHaveTextContent('não é válido');
    await userEvent.clear(screen.getByLabelText('CPF ou CNPJ'));
    await userEvent.type(screen.getByLabelText('CPF ou CNPJ'), '529.982.247-25');
    expect(screen.getByRole('button', { name: 'Continuar' })).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Data de nascimento'), '1980-05-10');
    // Typed answers of the whole form: these two and the five of the address
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    await next();
    expect(screen.getAllByRole('textbox')).toHaveLength(5);
    await address();
    await userEvent.click(screen.getByRole('radio', { name: /^De R\$\s1\.500,00/ }));
    expect(screen.getByText(/Vamos informar R\$\s2\.250,00 por mês/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(await screen.findByText('Tudo certo para você receber.')).toBeInTheDocument();
    expect(fake.functionCalls).toHaveLength(1);
    expect(fake.functionCalls[0]).toMatchObject({ name: 'asaas-onboard', body: {
      name: 'Ana Maria Souza', email: 'ana@example.com', cpf_cnpj: '52998224725', birth_date: '1980-05-10', mobile_phone: '+5511987654321',
      income_value_cents: 225000, address: 'Rua A', address_number: '10', province: 'Lapa', postal_code: '05000000',
    } });
    expect(Object.values({ ...localStorage }).join()).not.toMatch(/529|05000/);
  });

  it('asks a company for its type and name, a high income in full, and keeps the answers after a refusal', async () => {
    fake.functionsHandlers['asaas-onboard'] = () => functionError(503, 'payments_not_configured');
    renderPro('/pro/recebimentos#recebimento');
    await userEvent.type(await screen.findByLabelText('CPF ou CNPJ'), '11.222.333/0001-81');
    expect(screen.queryByLabelText('Data de nascimento')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: 'MEI' }));
    await userEvent.type(screen.getByLabelText(/Nome da empresa/), 'Ana Limpezas');
    await next();
    await address();
    await userEvent.click(screen.getByRole('radio', { name: /^Mais de/ }));
    await userEvent.type(screen.getByLabelText(/Valor por mês/), '12000');
    await userEvent.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(fake.functionCalls[0]).toMatchObject({ body: { name: 'Ana Limpezas', company_type: 'MEI', income_value_cents: 1200000 } });
    expect(screen.getByLabelText(/Valor por mês/)).toHaveValue('12000');
  });

  it('asks for what the account does not have', async () => {
    profile = { ...profile, full_name: null, phone: null };
    renderPro('/pro/ganhos#recebimento');
    expect(await screen.findByLabelText('Nome completo, como está no CPF')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Celular com DDD')).toBeInTheDocument());
  });
});
