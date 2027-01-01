import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { combinado } from '../../copy/cliente/combinado';
import { inicio } from '../../copy/trabalho/inicio';
import { simples } from '../../copy/trabalho/simples';
import { baseTables, isEq, occupationRow, ok, providerRow, signInProvider, USER_ID, verificationPlanOf, type ProFake } from './fake';

// Whether who works can open a receiving account (DD258)
const receiving = vi.hoisted(() => ({ open: true }));
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({ ...original.DEFAULT_SETTINGS, receivingAccountsEnabled: receiving.open }),
  };
});

const { supabase } = await import('../../lib/supabase');
const { features } = await import('../../config/features');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

// Plan QT-07: /pro answers one question, "what do I do now?". The old panel, with the switch off, is painel.test.tsx.

let provider: (ReturnType<typeof providerRow> & { review_due_at?: string | null }) | null;
let documents: Array<Record<string, unknown>>;
let bookings: Array<Record<string, unknown>>;
let account: Record<string, unknown> | null;
/** Now is Monday, 21/12/2026, 12:00 in São Paulo. */
const booking = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  client_id: 'cl-1',
  provider_client_id: null,
  occupation_slug: 'diarista',
  period: '[2026-12-21T17:00:00Z,2026-12-21T19:00:00Z)',
  price_cents: 15000,
  status: 'paid',
  origin: 'platform',
  platform_fee_cents: 0,
  notes: null,
  canceled_reason: null,
  created_at: '2026-12-01T12:00:00Z',
  ...overrides,
});
const photo = (part: string, extra: object = {}) => ({ step: 'documento_selfie', part, status: 'accepted', rejection_reason: null, ...extra });

beforeEach(() => {
  receiving.open = true;
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T15:00:00Z') });
  localStorage.clear();
  provider = providerRow();
  documents = [photo('documento'), photo('selfie')];
  bookings = [];
  account = null;
  fake.reset();
  signInProvider(fake);
  fake.tables = {
    ...baseTables({ provider: null }),
    providers: () => ok(provider),
    provider_occupations: () => ok([occupationRow('diarista', { approved: provider?.status === 'approved' })]),
    provider_neighborhoods: () => ok([{ neighborhood_id: 'nb-lapa' }]),
    bookings: () => ok(bookings),
    // The phone of the client is a single read; the names of the list are not
    profiles: call => ok(call.single ? { id: 'cl-1', full_name: 'Maria Souza', phone: isEq(call, 'id', USER_ID) ? null : '+5551999990000' } : [{ id: 'cl-1', full_name: 'Maria Souza' }]),
    services: () => ok([{ id: 's1', active: true }]),
    availability: () => ok([{ id: 'a1', weekday: 1, start_time: '09:00:00', end_time: '18:00:00' }]),
    provider_payment_accounts: () => ok(account),
  };
  fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(['documento_selfie'], documents, true));
  // One to answer, one already answered and one that has the maximum of prices
  fake.rpcs.open_requests_for_me = () => ok([
    { id: 'r1', my_proposal_id: null, proposal_count: 2 },
    { id: 'r2', my_proposal_id: 'p1', proposal_count: 1 },
    { id: 'r3', my_proposal_id: null, proposal_count: 3 },
  ]);
  fake.rpcs.booking_address = () => ok({ street: 'Rua das Flores', number: '120', complement: 'Apto 32', reference: null, editable: true });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

/** The card of the step; the page has no other main button. */
const card = async (title: string) => {
  const heading = await screen.findByRole('heading', { name: title });
  expect(screen.getAllByText('Seu próximo passo')).toHaveLength(1);
  expect(document.querySelectorAll('main .bg-primary.min-h-12, section .bg-primary.min-h-12')).toHaveLength(1);
  return within(heading.closest('section') as HTMLElement);
};

describe('/pro', () => {
  it('invites who has no registration to create one', async () => {
    provider = null;
    renderPro('/pro');
    const step = await card('Crie o seu cadastro');
    expect(step.getByText(inicio.passos.comecar.texto)).toBeInTheDocument();
    expect(step.getByRole('link', { name: 'Começar' })).toHaveAttribute('href', '/pro/cadastro');
    expect(screen.queryByRole('heading', { name: /ainda não é profissional/ })).not.toBeInTheDocument();
  });

  it.each(['/pro', '/pro/pedidos', '/pro/cadastro'])('%s: when the registration cannot be read, never invites to create another one', async address => {
    fake.tables.providers = () => ({ data: null, error: { name: 'TypeError', message: 'Failed to fetch' } });
    renderPro(address);
    const retry = await screen.findByRole('button', { name: 'Tentar de novo' });
    expect(screen.queryByText(inicio.passos.comecar.titulo)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'O que você faz?' })).not.toBeInTheDocument();

    // Still without network: the same message again, after the tap was seen to work
    await userEvent.click(retry);
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeInTheDocument();

    fake.tables.providers = () => ok(provider);
    await userEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('navigation', { name: 'Ferramentas do profissional' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tentar de novo' })).not.toBeInTheDocument();
  });

  it('reads the registration again by itself when the network is back', async () => {
    fake.tables.providers = () => ({ data: null, error: { name: 'TypeError', message: 'Failed to fetch' } });
    renderPro('/pro');
    await screen.findByRole('button', { name: 'Tentar de novo' });
    fake.tables.providers = () => ok(provider);
    act(() => void window.dispatchEvent(new Event('online')));
    expect(await screen.findByRole('navigation', { name: 'Ferramentas do profissional' })).toBeInTheDocument();
  });

  it('shows the expected date to who is in review, and nothing about requests', async () => {
    provider = { ...providerRow({ status: 'pending_review' }), review_due_at: '2026-12-24' };
    renderPro('/pro');
    const step = await card('O seu cadastro está em análise');
    expect(await step.findByText('Previsão de resposta: até quinta, 24/12.')).toBeInTheDocument();
    expect(step.getByText('Volte aqui para ver a resposta.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Pedidos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /atendimento/i })).not.toBeInTheDocument();
    expect(fake.rpcCalls.some(call => call.name === 'open_requests_for_me')).toBe(false);
  });

  it('shows the answer of the team to who comes back to the tab', async () => {
    provider = providerRow({ status: 'pending_review' });
    renderPro('/pro');
    await card('O seu cadastro está em análise');
    provider = providerRow();
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await card('1 pedido espera o seu preço');
  });

  it('while the team looks at the registration, goes straight to the hours, never to the requests', async () => {
    provider = providerRow({ status: 'pending_review' });
    fake.tables.availability = () => ok([]);
    renderPro('/pro');
    const step = await card('O seu cadastro está em análise');
    expect(step.getByRole('link', { name: 'Escolher os horários' })).toHaveAttribute('href', '/pro/agenda#horarios');
    expect(document.querySelector('main a[href="/pro/pedidos"], section a[href="/pro/pedidos"]')).toBeNull();
  });

  it('shows why a document came back and where to send it again', async () => {
    provider = providerRow({ status: 'pending_review' });
    documents = [photo('documento'), photo('selfie', { status: 'rejected', rejection_reason: 'Tire outra, de frente.' })];
    renderPro('/pro');
    const step = await card('Envie de novo: Selfie');
    expect(step.getByText('O que a equipe pediu: Tire outra, de frente.')).toBeInTheDocument();
    expect(step.getByRole('link', { name: 'Enviar de novo' })).toHaveAttribute('href', '/pro/cadastro');
  });

  it('shows the open requests on the card, without the old cards nor a second mention of them', async () => {
    renderPro('/pro');
    // The request that already has three prices waits for nobody
    const step = await card('1 pedido espera o seu preço');
    expect(step.getByRole('link', { name: 'Ver pedidos' })).toHaveAttribute('href', '/pro/pedidos');
    expect(screen.queryByRole('heading', { name: 'Pedidos' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /atendimento/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Pendências|Seu cadastro/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver minha página' })).toHaveAttribute('href', '/p/ana-souza');
    expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute('aria-current', 'page');
  });

  it('puts a waiting request before the hours and the price', async () => {
    fake.tables.availability = () => ok([]);
    fake.tables.services = () => ok([]);
    renderPro('/pro');
    await card('1 pedido espera o seu preço');
  });

  it('says plainly when nothing waits', async () => {
    fake.rpcs.open_requests_for_me = () => ok([]);
    renderPro('/pro');
    expect((await card('Está tudo pronto')).getByText(inicio.passos.pronto.texto)).toBeInTheDocument();
  });

  it('does not promise requests to who turned them off', async () => {
    provider = providerRow({ accepts_platform_requests: false });
    fake.rpcs.open_requests_for_me = () => ok([]);
    renderPro('/pro');
    expect((await card('Você não está recebendo pedidos novos')).getByRole('link', { name: 'Ver pedidos' })).toBeInTheDocument();
    expect(screen.queryByText(inicio.passos.pronto.texto)).not.toBeInTheDocument();
  });

  it('keeps the requests below a more urgent step, in at most three blocks', async () => {
    bookings = [booking('b-1', { status: 'accepted' })];
    renderPro('/pro');
    const step = await card('Você tem um serviço marcado');
    expect(step.getByText('O cliente só paga pelo app depois que você disser onde quer receber.')).toBeInTheDocument();
    expect(step.getByRole('link', { name: 'Cadastrar' })).toHaveAttribute('href', '/pro/ganhos#recebimento');
    expect(screen.getByRole('heading', { name: 'Próximo atendimento' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Pedidos' })).toBeInTheDocument();
    expect(screen.getByText('1 pedido espera o seu preço.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Ver minha página' })).not.toBeInTheDocument();
  });

  it('never sends anyone to open an account while none can be opened (DD258)', async () => {
    receiving.open = false;
    bookings = [booking('b-1', { status: 'accepted' })];
    fake.rpcs.open_requests_for_me = () => ok([]);
    renderPro('/pro');
    await card(inicio.passos.pronto.titulo);
    expect(screen.queryByText(inicio.passos.receber.texto)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: inicio.passos.receber.botao })).not.toBeInTheDocument();
  });

  it('does not ask again for the data that is already in analysis, nor says that everything is ready', async () => {
    account = { status: 'pending_kyc', created_at: '2026-12-21T14:00:00Z' };
    bookings = [booking('b-1', { status: 'accepted' })];
    fake.rpcs.open_requests_for_me = () => ok([]);
    renderPro('/pro');
    const step = await card('Você tem um serviço marcado');
    expect(step.getByText(inicio.passos.receber.emAnalise)).toBeInTheDocument();
    expect(step.getByRole('link', { name: inicio.verAgenda })).toHaveAttribute('href', '/pro/agenda');
    expect(screen.queryByRole('link', { name: inicio.passos.receber.botao })).not.toBeInTheDocument();
  });

  // Audit finding 4: an accepted job said neither where it was nor how to call the client
  describe('the jobs', () => {
    const region = async (name: string) => within(await screen.findByRole('region', { name }));

    it('says where the job of today is and how to talk to the client', async () => {
      account = { status: 'active', created_at: '2026-12-01T12:00:00Z' };
      bookings = [booking('b-1'), booking('b-2', { status: 'in_progress', period: '[2026-12-21T20:00:00Z,2026-12-21T21:00:00Z)' }), booking('b-3', { period: '[2026-12-24T17:00:00Z,2026-12-24T19:00:00Z)' })];
      renderPro('/pro');
      const jobs = await region('Próximos atendimentos');
      // Only the jobs of today; the others are in the agenda
      expect(jobs.getAllByRole('heading', { level: 3 }).map(item => item.textContent)).toEqual(['Hoje, 14:00 às 16:00', 'Hoje, 17:00 às 18:00']);
      expect(await jobs.findAllByText('Rua das Flores, 120', { exact: false })).toHaveLength(2);
      expect(jobs.getAllByText('Complemento: Apto 32')).toHaveLength(2);
      const [whatsapp] = jobs.getAllByRole('link', { name: combinado.whatsapp });
      expect(whatsapp).toHaveAttribute('href', expect.stringContaining('wa.me/5551999990000'));
      expect(decodeURIComponent(whatsapp.getAttribute('href')!)).toContain('21/12/2026, 14:00 às 16:00');
      expect(jobs.getAllByRole('link', { name: /^Ligar/ })[0]).toHaveAttribute('href', 'tel:+5551999990000');
      expect(jobs.getByRole('link', { name: 'Ver a agenda' })).toHaveAttribute('href', '/pro/agenda');
      expect(fake.rpcCalls.filter(call => call.name === 'booking_address').map(call => call.args)).toEqual([{ p_booking: 'b-1' }, { p_booking: 'b-2' }]);
    });

    it('shows the next one when today is free, and only its link when it is far', async () => {
      bookings = [booking('b-9', { period: '[2026-12-29T17:00:00Z,2026-12-29T19:00:00Z)' }), booking('b-8', { status: 'requested', period: '[2026-12-21T17:00:00Z,2026-12-21T19:00:00Z)' })];
      renderPro('/pro');
      const jobs = await region('Próximo atendimento');
      expect(jobs.getByRole('heading', { level: 3, name: 'Terça, 29/12, 14:00 às 16:00' })).toBeInTheDocument();
      expect(jobs.getByRole('link', { name: simples.trabalho.verEndereco })).toHaveAttribute('href', '/atendimentos/b-9');
      // A list of the next weeks does not read one address and one phone for each job
      expect(fake.rpcCalls.some(call => call.name === 'booking_address')).toBe(false);
    });

    it('says when the client has not told the address nor a phone', async () => {
      fake.rpcs.booking_address = () => ok(null);
      fake.tables.profiles = call => ok(call.single ? { id: 'cl-1', full_name: 'Maria Souza', phone: null } : []);
      bookings = [booking('b-1')];
      renderPro('/pro');
      const jobs = await region('Próximo atendimento');
      expect(await jobs.findByText(combinado.semEnderecoCliente)).toBeInTheDocument();
      expect(await jobs.findByText(combinado.semTelefoneCliente)).toBeInTheDocument();
      expect(jobs.queryByRole('link', { name: combinado.whatsapp })).not.toBeInTheDocument();
    });

    it('never says "not informed" when the read failed, and tries again', async () => {
      const works = fake.tables.profiles;
      const noConnection = () => {
        fake.rpcs.booking_address = () => ({ data: null, error: { message: 'Failed to fetch' } });
        fake.tables.profiles = call => (call.single && !isEq(call, 'id', USER_ID) ? { data: null, error: { message: 'Failed to fetch' } } : works(call));
      };
      noConnection();
      bookings = [booking('b-1')];
      renderPro('/pro');
      const jobs = await region('Próximo atendimento');
      expect(await jobs.findByText(combinado.enderecoFalhou, { exact: false })).toBeInTheDocument();
      expect(jobs.queryByText(combinado.semEnderecoCliente)).not.toBeInTheDocument();
      expect(jobs.queryByText(combinado.semTelefoneCliente)).not.toBeInTheDocument();
      fake.rpcs.booking_address = () => ok({ street: 'Rua das Flores', number: '120', complement: null, reference: null, editable: true });
      fake.tables.profiles = works;
      await userEvent.click(jobs.getByRole('button', { name: combinado.tentar }));
      expect(await jobs.findByText('Rua das Flores, 120', { exact: false })).toBeInTheDocument();
      expect(await jobs.findByRole('link', { name: /^Ligar/ })).toBeInTheDocument();
      // Without a connection later on, the address and the phone already read stay on the screen
      noConnection();
      act(() => { document.dispatchEvent(new Event('visibilitychange')); });
      await waitFor(() => expect(fake.rpcCalls.filter(call => call.name === 'booking_address')).toHaveLength(3));
      expect(jobs.getByText('Rua das Flores, 120', { exact: false })).toBeInTheDocument();
      expect(jobs.getByRole('link', { name: /^Ligar/ })).toBeInTheDocument();
    });

    it('says that only the phone could not be read, and tries again', async () => {
      const works = fake.tables.profiles;
      fake.rpcs.booking_address = () => ok({ street: 'Rua das Flores', number: '120', complement: null, reference: null, editable: true });
      fake.tables.profiles = call => (call.single && !isEq(call, 'id', USER_ID) ? { data: null, error: { message: 'Failed to fetch' } } : works(call));
      bookings = [booking('b-1')];
      renderPro('/pro');
      const jobs = await region('Próximo atendimento');
      expect(await jobs.findByText('Rua das Flores, 120', { exact: false })).toBeInTheDocument();
      expect(await jobs.findByText(combinado.telefoneFalhou, { exact: false })).toBeInTheDocument();
      expect(jobs.queryByText(combinado.semTelefoneCliente)).not.toBeInTheDocument();
      fake.tables.profiles = works;
      await userEvent.click(jobs.getByRole('button', { name: combinado.tentar }));
      expect(await jobs.findByRole('link', { name: /^Ligar/ })).toBeInTheDocument();
    });

    it('asks no address for a client of the person, whose data are in "Clientes"', async () => {
      bookings = [booking('b-1', { origin: 'own', client_id: null, status: 'accepted' })];
      renderPro('/pro');
      const jobs = await region('Próximo atendimento');
      expect(jobs.queryByRole('link', { name: simples.trabalho.verEndereco })).not.toBeInTheDocument();
      expect(jobs.queryByText(combinado.semEnderecoCliente)).not.toBeInTheDocument();
      expect(fake.rpcCalls.some(call => call.name === 'booking_address')).toBe(false);
    });
  });

  it('takes a suspended person to a human, by WhatsApp when there is a number', async () => {
    provider = providerRow({ status: 'suspended' });
    const first = renderPro('/pro');
    expect((await card('O seu cadastro está suspenso')).getByRole('link', { name: 'Falar com uma pessoa' })).toHaveAttribute('href', '/sac');
    first.unmount();
    vi.spyOn(features, 'conciergeWhatsApp', 'get').mockReturnValue('5511900000000');
    renderPro('/pro');
    expect((await card('O seu cadastro está suspenso')).getByRole('link', { name: /Falar com uma pessoa/ })).toHaveAttribute('href', expect.stringContaining('wa.me/5511900000000'));
  });

  it('guesses nothing when a read fails, and tries again', async () => {
    fake.tables.availability = () => ({ data: null, error: { code: '42501', message: 'rls' } });
    renderPro('/pro');
    expect(await screen.findByRole('alert')).toHaveTextContent('Você não tem permissão');
    expect(screen.queryByText('Seu próximo passo')).not.toBeInTheDocument();
  });

  it('reads again after a failure of the connection', async () => {
    fake.rpcs.provider_verification_plan = () => ({ data: null, error: { message: 'offline' } });
    renderPro('/pro');
    await screen.findByRole('alert');
    fake.rpcs.provider_verification_plan = () => ok(verificationPlanOf(['documento_selfie'], documents, true));
    await userEvent.click(screen.getByRole('button', { name: /Tentar/ }));
    await card('1 pedido espera o seu preço');
  });

  it.each(['/pro/agenda', '/pro/pedidos', '/pro/ganhos', '/pro/mais', '/pro/servicos'])('says the same on %s to who has no registration', async path => {
    provider = null;
    renderPro(path);
    expect((await card('Crie o seu cadastro')).getByRole('link', { name: 'Começar' })).toHaveAttribute('href', '/pro/cadastro');
    expect(screen.queryByText(/ainda não é profissional|página própria/)).not.toBeInTheDocument();
  });

  it('drops the yellow notice of the other screens, which the home replaces', async () => {
    provider = providerRow({ status: 'draft' });
    renderPro('/pro/servicos');
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('note')).not.toBeInTheDocument();
  });
});
