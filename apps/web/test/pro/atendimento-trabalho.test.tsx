import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { atendimento } from '../../copy/cliente/atendimento';
import { combinado } from '../../copy/cliente/combinado';
import { ganhos } from '../../copy/trabalho/ganhos';
import { inicio } from '../../copy/trabalho/inicio';
import { pedidos as textos } from '../../copy/trabalho/pedidos';
import { simples } from '../../copy/trabalho/simples';
import { forgetRideNetwork } from '../../lib/useRideNetwork';
import { expectAccessibleScreen } from '../a11y/contract';
import { CLIENT_ID, PROVIDER_ID, bookingRow, newWorld, noAdmin, paymentRow, worldTables, type FakeSupabase, type World } from '../cliente/fake';
import { providerRow } from './fake';

// Whether who works can open a receiving account (DD258)
const receiving = vi.hoisted(() => ({ open: true }));
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, receivingAccountsEnabled: receiving.open }) };
});
vi.mock('../../lib/supabase', async () => {
  const { createFakeSupabase } = await import('../web/fakeSupabase');
  return { supabase: createFakeSupabase(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { AuthProvider } = await import('../../contexts/AuthContext');
const { default: AtendimentoDetalhe } = await import('../../pages/cliente/AtendimentoDetalhe');
const { default: BottomNav } = await import('../../components/BottomNav');
const fake = supabase as unknown as FakeSupabase;

// /atendimentos/:id for who works, on the page of the job.

const t = simples.trabalho;
let world: World;
let account: object | null;

/** Now is Monday, 21/12/2026, 12:00 in São Paulo; the job is on Tuesday of the week after. */
const job = (overrides: object = {}) => bookingRow({ period: '["2026-12-29 17:00:00+00","2026-12-29 19:00:00+00")', ...overrides });
const TODAY = { period: '["2026-12-21 17:00:00+00","2026-12-21 19:00:00+00")' };

beforeEach(() => {
  receiving.open = true;
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T15:00:00Z') });
  sessionStorage.clear();
  localStorage.clear();
  forgetRideNetwork();
  fake.reset();
  world = newWorld(PROVIDER_ID);
  account = { status: 'active', created_at: '2026-12-01T12:00:00Z' };
  const tables = worldTables(world);
  fake.tables = {
    ...tables,
    profiles: call => (call.single && call.filters.some(([, , id]) => id === CLIENT_ID)
      ? { data: { id: CLIENT_ID, phone: '+5551999990000' }, error: null }
      : tables.profiles(call)),
    provider_payment_accounts: () => ({ data: account, error: null }),
  };
  fake.rpcs = {
    ...noAdmin,
    ride_network_open: () => ({ data: false, error: null }),
    booking_address: () => ({ data: { street: 'Rua das Flores', number: '120', complement: null, reference: null, editable: true }, error: null }),
    transition_booking: args => {
      world.bookings = [{ ...world.bookings[0], status: args?.p_to }];
      return { data: args?.p_to, error: null };
    },
  };
  fake.session = { access_token: 't', user: { id: PROVIDER_ID, email: 'ana@example.com' } };
});
afterEach(() => vi.useRealTimers());

const show = (bar: ReactNode = null) =>
  render(
    <AuthProvider>
      <MemoryRouter initialEntries={['/atendimentos/book-1']}>
        <Routes>
          <Route path="/atendimentos/:id" element={<AtendimentoDetalhe />} />
        </Routes>
        {bar}
      </MemoryRouter>
    </AuthProvider>,
  );
const open = async (overrides: object = {}) => {
  world.bookings = [job(overrides)];
  const page = show();
  await screen.findByRole('heading', { level: 1, name: t.titulo });
  return page;
};
const main = () => [...document.querySelectorAll('.bg-primary.min-h-12')].map(item => item.textContent);
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const moves = () => fake.rpcCalls.filter(call => call.name === 'transition_booking').map(call => call.args);

describe('/atendimentos/:id for who works', () => {
  it('starts by when, who, where and how to talk to the client, with one main button', async () => {
    await open({ status: 'paid', notes: 'Levar produtos' });
    // The address is read whatever the day is: this is where the link of the agenda leads
    expect(await screen.findByText('Rua das Flores, 120', { exact: false })).toHaveTextContent('Onde: Rua das Flores, 120');
    expect(screen.getByRole('heading', { level: 2, name: 'Terça, 29/12, 14:00 às 16:00' })).toBeInTheDocument();
    expect(screen.getByText(/Maria Cliente · Diarista/)).toHaveTextContent('R$ 180,00');
    expect(screen.getByRole('link', { name: combinado.whatsapp })).toHaveAttribute('href', expect.stringContaining('wa.me/5551999990000'));
    expect(screen.getByRole('link', { name: /^Ligar/ })).toHaveAttribute('href', 'tel:+5551999990000');
    expect(screen.getByText(t.observacoes('Levar produtos'))).toBeInTheDocument();
    expect(main()).toEqual([textos.comecar]);
    expect(screen.getByRole('link', { name: t.voltarAgenda })).toHaveAttribute('href', '/pro/agenda');
    expectAccessibleScreen();
  });

  it('uses the words of the agenda, never the ones of the database', async () => {
    await open({ status: 'accepted' });
    expect(screen.getByText(t.situacao.accepted)).toBeInTheDocument();
    expect(screen.queryByText(/Aceito$|Iniciar atendimento|O que você pode fazer|Marcar como concluído/)).not.toBeInTheDocument();
    expect(screen.queryByText('Transporte opcional do profissional')).not.toBeInTheDocument();
  });

  it('keeps the payment, the history, the cancellation and the help under "Mais opções"', async () => {
    world.events = [
      { id: 'e1', booking_id: 'book-1', from_status: null, to_status: 'requested', actor_id: CLIENT_ID, reason: null, at: '2026-12-10T12:00:00Z' },
      { id: 'e2', booking_id: 'book-1', from_status: 'requested', to_status: 'accepted', actor_id: PROVIDER_ID, reason: null, at: '2026-12-10T15:30:00Z' },
    ];
    await open({ status: 'accepted' });
    const hidden = [screen.getByText(t.semPagamento), screen.getByText(`${t.situacao.requested} → ${t.situacao.accepted}`), screen.getByRole('button', { name: t.cancelar }), screen.getByRole('link', { name: atendimento.sac })];
    for (const item of hidden) expect(item).not.toBeVisible();
    await userEvent.click(screen.getByText(simples.maisOpcoes));
    for (const item of hidden) expect(item).toBeVisible();
    expectAccessibleScreen();
  });

  it('says the district before the accept, and what is left after the commission once accepted', async () => {
    const asked = await open({ status: 'requested', neighborhoods: { name: 'Lapa' } });
    expect(screen.getByText(textos.bairro('Lapa'))).toBeInTheDocument();
    asked.unmount();
    await open({ status: 'accepted', neighborhoods: { name: 'Lapa' }, platform_fee_cents: 1800 });
    expect(screen.getByText(/^Você recebe R\$\s162,00$/)).toBeInTheDocument();
    // The address of the client is on this page now
    expect(screen.queryByText(textos.bairro('Lapa'))).not.toBeInTheDocument();
  });

  it('says how much was paid', async () => {
    world.payments = [paymentRow()];
    await open({ status: 'paid' });
    expect(screen.getByText(/O cliente pagou R\$\s180,00 pelo app\./)).toBeInTheDocument();
  });

  it('starts and finishes the job of today, and gives the focus to the answer', async () => {
    await open({ status: 'paid', ...TODAY });
    await press(textos.comecar);
    expect(await screen.findByText(t.situacao.in_progress)).toBeInTheDocument();
    await press(t.terminar);
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: t.terminarSim }));
    await waitFor(() => expect(screen.getByText(t.terminadoConfirma)).toHaveFocus());
    expect(moves().map(args => args?.p_to)).toEqual(['in_progress', 'completed']);
    expect(await screen.findByText(t.situacao.completed)).toBeInTheDocument();
    expect(screen.getByText(t.esperaConfirmar)).toBeInTheDocument();
    expect(main()).toEqual([]);
  });

  it('holds "Começar" until the client pays, and shows it when the payment arrives', async () => {
    await open({ status: 'accepted' });
    expect(screen.getByText(textos.esperaPagamento)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: textos.comecar })).not.toBeInTheDocument();
    world.bookings = [job({ status: 'paid' })];
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(await screen.findByRole('button', { name: textos.comecar })).toBeInTheDocument();
  });

  it('asks where to receive with the words of the home and of the agenda, after the address and the phone', async () => {
    account = null;
    await open({ status: 'accepted' });
    const address = await screen.findByText('Rua das Flores, 120', { exact: false });
    const phone = await screen.findByRole('link', { name: /^Ligar/ });
    const notice = screen.getByText(inicio.passos.receber.texto);
    for (const before of [address, phone]) expect(before.compareDocumentPosition(notice) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('link', { name: inicio.passos.receber.botao })).toHaveAttribute('href', '/pro/ganhos#recebimento');
    expect(main()).toEqual([inicio.passos.receber.botao]);
    expect(screen.queryByText(textos.esperaPagamento)).not.toBeInTheDocument();
  });

  it('says that the client pays directly while no account can be opened (DD258)', async () => {
    receiving.open = false;
    account = null;
    await open({ status: 'accepted' });
    await userEvent.click(screen.getByText(simples.maisOpcoes));
    expect(screen.getByText(ganhos.conta.direto)).toBeInTheDocument();
    expect(screen.queryByText(inicio.passos.receber.texto)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: inicio.passos.receber.botao })).not.toBeInTheDocument();
    expect(main()).toEqual([textos.comecar]);
  });

  it('does not ask again for the data that is already in analysis', async () => {
    account = { status: 'pending_kyc', created_at: new Date().toISOString() };
    await open({ status: 'accepted' });
    expect(await screen.findByText(inicio.passos.receber.emAnalise)).toBeInTheDocument();
    expect(screen.queryByText(inicio.passos.receber.texto)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: inicio.passos.receber.botao })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: textos.comecar })).toBeInTheDocument();
  });

  it('knows 20 seconds later that Asaas approved the account after the page opened', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-21T15:00:00Z') });
    account = { status: 'pending_kyc', created_at: '2026-12-21T14:00:00Z' };
    await open({ status: 'accepted', ...TODAY });
    expect(screen.getByRole('button', { name: textos.comecar })).toBeInTheDocument();
    account = { status: 'active', created_at: '2026-12-21T14:00:00Z' };
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(await screen.findByText(textos.esperaPagamento)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: textos.comecar })).not.toBeInTheDocument();
  });

  it('shows "Começar" 20 seconds after the client pays, for who already receives', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-21T15:00:00Z') });
    await open({ status: 'accepted', ...TODAY });
    expect(screen.getByText(textos.esperaPagamento)).toBeInTheDocument();
    world.bookings = [job({ status: 'paid', ...TODAY })];
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(await screen.findByRole('button', { name: textos.comecar })).toBeInTheDocument();
  });

  it('waits for the payment when the account could not be read: not knowing counts as having one', async () => {
    fake.tables.provider_payment_accounts = () => ({ data: null, error: { code: 'P0001', message: 'not_allowed' } });
    await open({ status: 'accepted', ...TODAY });
    expect(screen.getByText(textos.esperaPagamento)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: textos.comecar })).not.toBeInTheDocument();
  });

  it('rereads seldom for who has no account: neither a payment nor an approval can arrive', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-21T15:00:00Z') });
    account = null;
    await open({ status: 'accepted' });
    const reads = () => fake.tableCalls.filter(call => call.table === 'booking_events').length;
    const first = reads();
    expect(first).toBeGreaterThan(0);
    await act(() => vi.advanceTimersByTimeAsync(120_000));
    expect(reads()).toBe(first);
    await act(() => vi.advanceTimersByTimeAsync(180_000));
    expect(reads()).toBe(first + 1);
  });

  it('answers a request, with what the person receives', async () => {
    fake.rpcs.compute_platform_fee = () => ({ data: 1800, error: null });
    await open({ status: 'requested' });
    expect(await screen.findByText(/Você recebe R\$\s162,00/)).toBeInTheDocument();
    expect(fake.rpcCalls.find(call => call.name === 'compute_platform_fee')?.args).toEqual({ p_booking: 'book-1' });
    // The address of a request that nobody accepted is not even asked for
    expect(fake.rpcCalls.some(call => call.name === 'booking_address')).toBe(false);
    expect(screen.getByRole('button', { name: textos.naoPosso })).toBeInTheDocument();
    await press(t.aceitar);
    await waitFor(() => expect(screen.getByText(t.aceito)).toHaveFocus());
    expect(moves()).toEqual([{ p_booking: 'book-1', p_to: 'accepted', p_reason: null }]);
  });

  it.each([
    ['released', t.situacao.released, t.encerrado],
    ['canceled', t.situacao.canceled, atendimento.cancelado],
    ['disputed', t.situacao.disputed, atendimento.comProblema],
  ])('says what happened to a job that is %s, with nothing to tap', async (status, word, sentence) => {
    await open({ status, canceled_reason: status === 'canceled' ? 'Viajei' : null });
    expect(screen.getByText(word)).toBeInTheDocument();
    expect(screen.getByText(sentence)).toBeInTheDocument();
    expect(main()).toEqual([]);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    if (status === 'canceled') expect(screen.getByText(t.motivo('Viajei'))).toBeInTheDocument();
    // With a problem open, the way to a person is in sight
    if (status === 'disputed') expect(screen.getByRole('link', { name: atendimento.sac })).toBeVisible();
    expectAccessibleScreen();
  });

  it('shows the stars of the client', async () => {
    world.reviews = [{ id: 'rev-1', booking_id: 'book-1', client_id: CLIENT_ID, provider_id: PROVIDER_ID, rating: 4, comment: 'Muito bom', published: true, created_at: '2026-12-30T12:00:00Z' }];
    await open({ status: 'released' });
    expect(within(screen.getByRole('region', { name: t.nota })).getByText('Muito bom')).toBeInTheDocument();
  });

  it('says that the client wants another time', async () => {
    fake.tables.service_project_notices = () => ({ data: { created_at: '2026-12-20T15:00:00Z' }, error: null });
    await open({ status: 'accepted' });
    expect(within(screen.getByRole('region', { name: t.mudancaTitulo })).getByText(t.mudancaTexto)).toBeInTheDocument();
  });

  it('offers the ride to the job only while the rides are open', async () => {
    fake.rpcs.ride_network_open = () => ({ data: true, error: null });
    await open({ status: 'paid' });
    expect(await screen.findByRole('link', { name: t.transporte })).toHaveAttribute('href', '/atendimentos/book-1/mobilidade');
  });

  it('says that the client informed nothing yet, and shows the address when it comes', async () => {
    const works = fake.rpcs.booking_address;
    fake.rpcs.booking_address = () => ({ data: null, error: null });
    await open({ status: 'paid' });
    expect(await screen.findByText(combinado.semEnderecoCliente)).toBeInTheDocument();
    fake.rpcs.booking_address = works;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(await screen.findByText('Rua das Flores, 120', { exact: false })).toBeInTheDocument();
  });

  it('keeps what was read when the connection fails, and lets the person try again', async () => {
    await open({ status: 'paid' });
    world.errors.bookings = { message: 'Failed to fetch' };
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: textos.comecar })).toBeInTheDocument();
    delete world.errors.bookings;
    await press('Tentar de novo');
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it.each([
    ['who works', 'cliente', {}, ['Início', 'Pedidos', 'Agenda', 'Ganhos']],
    ['who needs the service', 'profissional', { client_id: PROVIDER_ID, provider_id: 'prov-2' }, ['Início', 'Trabalho', 'Meus serviços', 'Minha conta']],
  ])('opened from an e-mail, gives the bar of %s to whoever used the other side last', async (_side, last, whose, bar) => {
    localStorage.setItem('workeasy:papel', last);
    // The same person has a registration and also asks for services
    const others = fake.tables.providers;
    fake.tables.providers = call => (call.single ? { data: providerRow(), error: null } : others(call));
    world.bookings = [job(whose)];
    show(<BottomNav />);
    const menu = within(await screen.findByRole('navigation', { name: 'Navegação principal no celular' }));
    await waitFor(() => expect(menu.getAllByRole('link').map(link => link.textContent)).toEqual(bar));
  });

  it('has a way out when the first read fails', async () => {
    world.bookings = [job({ status: 'paid' })];
    world.errors.bookings = { message: 'Failed to fetch' };
    show();
    await screen.findByRole('alert');
    delete world.errors.bookings;
    await press('Tentar de novo');
    expect(await screen.findByRole('heading', { level: 1, name: t.titulo })).toBeInTheDocument();
  });
});
