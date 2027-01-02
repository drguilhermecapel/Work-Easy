import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ganhos as g, recebimento as r, renovacao } from '../../copy/trabalho/ganhos';
import { expectAccessibleScreen } from '../a11y/contract';
import { baseTables, functionData, functionError, ok, profileRow, providerRow, signInProvider, USER_ID, type ProFake } from './fake';

// Whether who works can open a receiving account (DD258)
const receiving = vi.hoisted(() => ({ open: true }));
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, receivingAccountsEnabled: receiving.open }) };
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
  receiving.open = true;
  localStorage.clear();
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
const jobLine = async (name: RegExp) => within((await screen.findByRole('heading', { level: 3, name })).closest('li') as HTMLElement);

describe('earnings', () => {
  it('opens the receiving form for an approved provider without a job and never charges on entry', async () => {
    renderPro('/pro/ganhos#conta');
    expect(await screen.findByLabelText('CPF ou CNPJ')).toBeInTheDocument();
    expect(fake.functionCalls).toEqual([]);
  });

  it.each(['#conta', '#recebimento', ''])('/pro/ganhos%s: no form and no offer while no account can be opened (DD258)', async hash => {
    receiving.open = false;
    bookings = [job()];
    renderPro(`/pro/ganhos${hash}`);
    expect(await screen.findByText(g.conta.direto)).toBeInTheDocument();
    expect(screen.queryByLabelText('CPF ou CNPJ')).not.toBeInTheDocument();
    expect(offer()).toBeNull();
    expect(screen.queryByText(g.conta.depois)).not.toBeInTheDocument();
    expect(fake.functionCalls).toEqual([]);
    expectAccessibleScreen();
  });

  it('keeps an account that already exists working with the switch off (DD258)', async () => {
    receiving.open = false;
    account = { status: 'active', created_at: '2030-01-01T12:00:00Z' };
    renderPro('/pro/ganhos');
    expect(await screen.findByText(g.conta.ativa)).toBeInTheDocument();
    expect(screen.queryByText(g.conta.direto)).not.toBeInTheDocument();
  });

  it('lets a client switch accounts without opening a payment account', async () => {
    fake.tables.providers = () => ok(null);
    profile = profileRow(USER_ID, { role: 'client' });
    renderPro('/pro/ganhos#conta');
    await userEvent.click(await screen.findByRole('button', { name: 'Sair e entrar com a conta profissional' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/entrar?next=%2Fpro%2Fganhos%23conta'));
    expect(fake.functionCalls).toEqual([]);
  });
  it('shows for each job what was charged and what is left for the person', async () => {
    account = { status: 'active', created_at: '2030-01-01T12:00:00Z' };
    bookings = [job({ status: 'completed' })];
    payments = [{ id: 'p1', booking_id: 'b1', quote_id: null, amount_cents: 18000, platform_fee_cents: 1800, status: 'received', received_at: new Date().toISOString(), created_at: '2030-01-02T12:00:00Z' }];
    renderPro('/pro/ganhos');
    await heading();
    const line = await jobLine(/Diarista/);
    expect(line.getByText(/Você recebe R\$\s162,00/)).toBeInTheDocument();
    expect(line.getByText(/Cobrado do cliente: R\$\s180,00/)).toBeInTheDocument();
    expect(line.getByText(/Comissão do WorkEasy: R\$\s18,00/)).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Ganhos' })).getByText(/^R\$\s162,00$/)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/retenç|Liberado/i);
    expect(offer()).toBeNull();
    expect(screen.queryByText(g.tarifa)).not.toBeInTheDocument();
    expectAccessibleScreen();
  });

  it('says what the client pays, never "você recebe", while only the fee of the payment comes out of it', async () => {
    account = { status: 'active', created_at: '2030-01-01T12:00:00Z' };
    bookings = [job(), job({ id: 'b2', occupation_slug: 'pintor', status: 'completed' })];
    payments = [{ id: 'p2', booking_id: 'b2', quote_id: null, amount_cents: 20000, platform_fee_cents: 0, status: 'received', received_at: new Date().toISOString(), created_at: '2030-01-02T12:00:00Z' }];
    renderPro('/pro/ganhos');
    const waiting = await jobLine(/Diarista/);
    expect(waiting.getByText(/^O cliente paga R\$\s180,00$/)).toBeInTheDocument();
    expect(waiting.getByText('A tarifa do pagamento é descontada.')).toBeInTheDocument();
    expect(waiting.getByText(g.situacao.esperando)).toBeInTheDocument();
    expect((await jobLine(/Pintor/)).getByText(/^O cliente pagou R\$\s200,00$/)).toBeInTheDocument();
    expect(screen.getByText(g.tarifa)).toBeInTheDocument();
    // Neither on the page nor in "Como funciona o pagamento": there is no commission to explain
    expect(screen.getByText(g.como.nada)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/comissão|você recebe |cobrado do cliente/i);
    expectAccessibleScreen();
  });

  it('tells apart the jobs with and without commission when the person has both', async () => {
    account = { status: 'active', created_at: '2030-01-01T12:00:00Z' };
    bookings = [job(), job({ id: 'b2', occupation_slug: 'pintor', platform_fee_cents: 1800 })];
    fake.rpcs.service_commission_options = () => ok([{ occupation_slug: 'pintor', version: 'r1', charging_enabled: true, terms_reference: 'https://terms.example.test/r1', accepted_at: '2030-01-01T12:00:00Z', applies_from: '2030-01-01T12:00:00Z' }]);
    renderPro('/pro/ganhos');
    expect((await jobLine(/Diarista/)).getByText(/^O cliente paga R\$\s180,00$/)).toBeInTheDocument();
    const charged = await jobLine(/Pintor ·/);
    expect(charged.getByText(/^Você recebe R\$\s162,00$/)).toBeInTheDocument();
    expect(charged.getByText(/Comissão do WorkEasy: R\$\s18,00/)).toBeInTheDocument();
    expect(screen.getByText(g.tarifaEmParte)).toBeInTheDocument();
    // Its rules stay one tap away
    for (const line of [g.como.comissao, g.como.recorrente, g.como.tarifa, g.como.proprios]) expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.queryByText(g.como.nada)).not.toBeInTheDocument();
  });

  it('shows what went back to the client, without a promise of money', async () => {
    bookings = [job({ status: 'canceled' })];
    payments = [{ id: 'p1', booking_id: 'b1', quote_id: null, amount_cents: 18000, platform_fee_cents: 0, status: 'refunded', received_at: null, created_at: '2030-01-02T12:00:00Z' }];
    renderPro('/pro/ganhos');
    const line = await jobLine(/Diarista/);
    expect(line.getByText(/^Cobrado do cliente: R\$\s180,00\.$/)).toBeInTheDocument();
    expect(line.getByText('Devolvido ao cliente')).toBeInTheDocument();
    expect(line.queryByText(/O cliente pag|Você recebe/)).not.toBeInTheDocument();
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
});

it('keeps the acceptance on record, and asks for none, while the commission is off', async () => {
  fake.rpcs.service_commission_options = () => ok([{
    occupation_slug: 'diarista', version: 'r2', charging_enabled: false, terms_reference: 'https://terms.example.test/r2', accepted_at: '2026-11-27T14:00:00Z', applies_from: '2026-11-27T14:00:00Z',
  }]);
  renderPro('/pro/ganhos');
  expect(await screen.findByText(g.condicoes.desativada)).toBeInTheDocument();
  expect(screen.getByText(g.condicoes.aceita('27/11/2026'))).toBeInTheDocument();
  expect(screen.getByRole('link', { name: g.condicoes.ler('r2'), hidden: true })).toHaveAttribute('href', 'https://terms.example.test/r2');
  expect(screen.queryByRole('button', { name: g.condicoes.revisar, hidden: true })).not.toBeInTheDocument();
});

it('stops a renewal of the old plan after a question, keeps the paid period and sells nothing', async () => {
  fake.tables.subscriptions = () => ok({ plan: 'pro', status: 'active', current_period_end: '2030-02-10T02:59:59Z', canceled_at: null });
  fake.functionsHandlers['subscriptions-manage'] = () => functionData({ status: 'canceled', plan: 'pro', pro_until: '2030-02-10T02:59:59Z' });
  renderPro('/pro/ganhos');
  expect(await screen.findByText(renovacao.vigente('09/02/2030'))).toBeInTheDocument();
  await userEvent.click(screen.getByRole('button', { name: renovacao.cancelar }));
  expect(fake.functionCalls).toEqual([]);
  await userEvent.click(screen.getByRole('button', { name: renovacao.sim }));
  expect(await screen.findByText(renovacao.canceladaAte('09/02/2030'))).toBeInTheDocument();
  expect(fake.functionCalls).toEqual([{ name: 'subscriptions-manage', body: { action: 'cancel' } }]);
  expect(document.body).not.toHaveTextContent(/teste grátis|Assinar/);
});

it.each(['/pro/recebimentos', '/pro/assinatura'])('the address of before (%s) opens the earnings', async path => {
  renderPro(path);
  expect(await heading()).toBeInTheDocument();
});

it('offers to go on with an account that stopped halfway', async () => {
  account = { status: 'creating', created_at: new Date(Date.now() - 6 * 60_000).toISOString() };
  renderPro('/pro/ganhos');
  expect(await screen.findByText(g.conta.retomar)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: g.conta.botao })).toBeInTheDocument();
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
    expect(screen.getByAltText('Serviços financeiros Asaas')).toBeVisible();
    expectAccessibleScreen();
    await userEvent.type(screen.getByLabelText('CPF ou CNPJ'), '111.111.111-11');
    expect(screen.getByRole('alert')).toHaveTextContent('não é válido');
    await userEvent.clear(screen.getByLabelText('CPF ou CNPJ'));
    await userEvent.type(screen.getByLabelText('CPF ou CNPJ'), '529.982.247-25');
    await userEvent.type(screen.getByLabelText('Data de nascimento'), '1980-05-10');
    // Typed answers of the whole form: these two and the five of the address
    expect(screen.getAllByRole('textbox')).toHaveLength(1);
    await next();
    expect(screen.getAllByRole('textbox')).toHaveLength(5);
    await address();
    await userEvent.click(screen.getByRole('radio', { name: /^De R\$\s1\.500,00/ }));
    expect(screen.getByText(/Vamos informar R\$\s2\.250,00 por mês/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Concluir' }));
    // It is said where the person is looking, and the questions are never offered again in between
    expect((await screen.findByText('Tudo certo para você receber.')).closest('[role="status"]')).toHaveFocus();
    expect(offer()).toBeNull();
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

  it('answers "Continuar" with what is missing, under each answer and above the button', async () => {
    renderPro('/pro/ganhos#recebimento');
    const id = await screen.findByLabelText('CPF ou CNPJ');
    expect(screen.getByRole('heading', { name: r.passos.voce })).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await next();
    expect(id).toHaveAccessibleDescription(r.faltas.documento);
    expect(id).toHaveFocus();
    expect(screen.getByRole('button', { name: 'Continuar' })).toHaveAccessibleDescription(r.faltas.documento);
    // A company is asked other things, and an option is asked for as an option
    await userEvent.type(id, '11.222.333/0001-81');
    expect(id).not.toHaveAttribute('aria-invalid');
    await next();
    expect(screen.getByRole('group', { name: r.tipo })).toHaveAccessibleDescription('Toque em uma das opções.');
    expect(screen.getByRole('radio', { name: 'MEI' })).toHaveFocus();
    expect(screen.getByLabelText(r.razao)).toHaveAccessibleDescription(r.faltas.razao);
    await userEvent.clear(id);
    await userEvent.type(id, '529.982.247-25');
    await next();
    const birth = screen.getByLabelText('Data de nascimento');
    expect(birth).toHaveAccessibleDescription(r.faltas.nascimento);
    expect(birth).toHaveFocus();
    await userEvent.type(birth, '1980-05-10');
    await next();
    // The next question starts clean, and going back finds the answers without a complaint
    expect(await screen.findByRole('heading', { name: r.passos.endereco })).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await next();
    for (const [label, missing] of [['CEP', r.faltas.cep], ['Rua ou avenida', r.faltas.rua], ['Número', r.faltas.numero], ['Bairro', r.faltas.bairro]]) {
      expect(screen.getByLabelText(label)).toHaveAccessibleDescription(missing);
    }
    expect(screen.getByLabelText(r.complemento)).not.toHaveAttribute('aria-invalid');
    await userEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByLabelText('CPF ou CNPJ')).toHaveValue('529.982.247-25');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await next();
    await address();
    await userEvent.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Toque em uma das opções.');
    await userEvent.click(screen.getByRole('radio', { name: /^Mais de/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Concluir' }));
    expect(screen.getByLabelText(/Valor por mês/)).toHaveAccessibleDescription(r.faltas.valor);
    expect(fake.functionCalls).toEqual([]);
  });

  it('gives the offer back to who leaves the first question', async () => {
    renderPro('/pro/ganhos#recebimento');
    await userEvent.click(await screen.findByRole('button', { name: 'Voltar' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Começar' }));
    expect(await screen.findByLabelText('CPF ou CNPJ')).toHaveValue('');
  });

  it('asks for what the account does not have', async () => {
    profile = { ...profile, full_name: null, phone: null };
    renderPro('/pro/ganhos#recebimento');
    expect(await screen.findByLabelText('Nome completo, como está no CPF')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Celular com DDD')).toBeInTheDocument());
  });
});

it('only requests verification links on demand and clears them on a new lookup', async () => {
  account = { status: 'pending_kyc', created_at: new Date().toISOString() };
  fake.functionsHandlers['asaas-onboard'] = () => functionData({ status: 'pending_kyc' });
  renderPro('/pro/ganhos');
  const check = await screen.findByRole('button', { name: g.conta.verificar });
  expect(fake.functionCalls).toHaveLength(1);
  const url = 'https://www.asaas.com/verify/fake-session';
  fake.functionsHandlers['asaas-onboard'] = () => functionData({ links: [url], support: true });
  await userEvent.click(check);
  expect(fake.functionCalls.at(-1)?.body).toEqual({ action: 'documents' });
  expect(await screen.findByRole('button', { name: g.conta.abrir(1) })).toBeInTheDocument();
  expect(screen.getByText(g.conta.suporte)).toBeInTheDocument();
  expect(document.body.innerHTML).not.toContain(url);
  fake.functionsHandlers['asaas-onboard'] = () => functionError(502, 'documents_unavailable');
  await userEvent.click(check);
  expect(await screen.findByText(g.conta.falha)).toBeInTheDocument();
  expect(screen.queryByText(g.conta.abrir(1))).not.toBeInTheDocument();
  expect(screen.queryByText(g.conta.ativa)).not.toBeInTheDocument();
});
