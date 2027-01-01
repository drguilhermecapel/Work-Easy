import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { combinado } from '../../copy/cliente/combinado';
import { inicio } from '../../copy/trabalho/inicio';
import { pedidos as textos } from '../../copy/trabalho/pedidos';
import { simples } from '../../copy/trabalho/simples';
import { forgetRideNetwork } from '../../lib/useRideNetwork';
import { expectAccessibleScreen } from '../a11y/contract';
import { baseTables, functionError, ok, providerRow, ruleError, signInProvider, type ProFake, type TableCall } from './fake';

// Whether who works can open a receiving account (DD258)
const receiving = vi.hoisted(() => ({ open: true }));
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, receivingAccountsEnabled: receiving.open }) };
});
vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

// The simple agenda of who works: where the job is, how to talk to the client and one action (audit findings 4, 12
// and 15). The hours and the options below are in modo-simples.test.tsx; the older sections, in agenda.test.tsx.

const t = simples.trabalho;
const h = simples.horarios;
type Row = Record<string, unknown>;
/** Now is Monday, 21/12/2026, 12:00 in São Paulo; this job is today, 14:00 às 16:00. */
const booking = (id: string, overrides: Row = {}): Row => ({
  id, client_id: 'cl-1', provider_client_id: null, occupation_slug: 'diarista', period: '[2026-12-21T17:00:00Z,2026-12-21T19:00:00Z)',
  price_cents: 15000, status: 'paid', origin: 'platform', platform_fee_cents: 0, notes: null, canceled_reason: null,
  created_at: '2026-12-01T12:00:00Z', ...overrides,
});
const THURSDAY = '[2026-12-24T17:00:00Z,2026-12-24T19:00:00Z)';
const WEEK = [1, 2, 3, 4, 5].map(weekday => ({ id: `a-${weekday}`, weekday, start_time: '08:00:00', end_time: '18:00:00' }));

let provider: ReturnType<typeof providerRow>;
let bookings: Row[];
let availability: Row[];
let account: Row | null;

beforeEach(() => {
  receiving.open = true;
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-21T15:00:00Z') });
  sessionStorage.clear();
  localStorage.clear();
  forgetRideNetwork();
  fake.reset();
  signInProvider(fake);
  provider = providerRow();
  bookings = [];
  availability = WEEK;
  account = { status: 'active', created_at: '2026-12-01T12:00:00Z' };
  fake.tables = {
    ...baseTables({ provider }),
    providers: () => ok(provider),
    provider_clients: () => ok([{ id: 'cli-1', client_id: null, name: 'Carlos Dias', phone: '+5511987654321', email: null, notes: null, origin: 'own', created_at: '2026-10-01T00:00:00Z' }]),
    provider_payment_accounts: () => ok(account),
    availability: () => ok(availability),
    time_off: () => ok([]),
    bookings: () => ok(bookings),
    // The phone of the client is a single read; the names of the list are not
    profiles: (call: TableCall) => ok(call.single ? { id: 'cl-1', full_name: 'Maria Souza', phone: '+5551999990000' } : [{ id: 'cl-1', full_name: 'Maria Souza' }]),
  };
  fake.rpcs.team_shift_agenda = () => ok([]);
  fake.rpcs.ride_network_open = () => ok(false);
  fake.rpcs.booking_address = () => ok({ street: 'Rua das Flores', number: '120', complement: null, reference: 'Portão azul', editable: true });
  fake.rpcs.set_weekly_hours = () => {
    availability = WEEK;
    return ok(null);
  };
  fake.rpcs.transition_booking = args => {
    bookings = bookings.map(item => (item.id === args?.p_booking ? { ...item, status: args?.p_to } : item));
    return ok(args?.p_to);
  };
});
afterEach(() => vi.useRealTimers());

const moves = () => fake.rpcCalls.filter(call => call.name === 'transition_booking').map(call => call.args);
const jobs = async () => within(await screen.findByRole('region', { name: simples.agenda.proximos }));
/** The buttons painted as the main one. A screen has at most one. */
const main = () => [...document.querySelectorAll('section .bg-primary.min-h-12')].map(item => item.textContent);
const dialog = () => within(screen.getByRole('dialog'));
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }));

describe('the job of today', () => {
  it('says where, how to talk to the client, and one action', async () => {
    bookings = [booking('b-1')];
    renderPro('/pro/agenda');
    const list = await jobs();
    expect(list.getByRole('heading', { level: 3, name: 'Hoje, 14:00 às 16:00' })).toBeInTheDocument();
    expect(list.getByText(/Maria Souza · Diarista/)).toHaveTextContent('R$ 150,00');
    expect(await list.findByText('Rua das Flores, 120', { exact: false })).toHaveTextContent('Onde: Rua das Flores, 120');
    expect(list.getByText('Referência: Portão azul')).toBeInTheDocument();
    expect(list.getByRole('link', { name: combinado.whatsapp })).toHaveAttribute('href', expect.stringContaining('wa.me/5551999990000'));
    expect(list.getByRole('link', { name: /^Ligar/ })).toHaveAttribute('href', 'tel:+5551999990000');
    expect(main()).toEqual([textos.comecar]);
    expectAccessibleScreen();
  });

  it('starts with one tap, and finishes after a question', async () => {
    bookings = [booking('b-1')];
    renderPro('/pro/agenda');
    await screen.findByRole('button', { name: textos.comecar });
    await press(textos.comecar);
    expect(await screen.findByText(t.situacao.in_progress)).toBeInTheDocument();
    expect(moves()).toEqual([{ p_booking: 'b-1', p_to: 'in_progress', p_reason: null }]);
    // The same button goes on to the end: the focus is not lost
    expect(screen.getByRole('button', { name: t.terminar })).toHaveFocus();

    await press(t.terminar);
    await userEvent.click(dialog().getByRole('button', { name: t.ainda }));
    expect(moves()).toHaveLength(1);
    await press(t.terminar);
    expect(dialog().getByText(t.terminarTexto)).toBeInTheDocument();
    await userEvent.click(dialog().getByRole('button', { name: t.terminarSim }));
    // The card leaves the list, so the answer takes the focus
    await waitFor(() => expect(screen.getByText(t.terminadoConfirma)).toHaveFocus());
    expect(moves()[1]).toEqual({ p_booking: 'b-1', p_to: 'completed', p_reason: null });
    expect((await jobs()).queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  });

  it('sends one change for two quick taps, without disabling the button, which would lose the focus', async () => {
    bookings = [booking('b-1')];
    renderPro('/pro/agenda');
    const start = await screen.findByRole('button', { name: textos.comecar });
    fireEvent.click(start);
    expect(start).toHaveTextContent(t.enviando);
    expect(start).toBeEnabled();
    fireEvent.click(start);
    expect(await screen.findByText(t.situacao.in_progress)).toBeInTheDocument();
    expect(moves()).toHaveLength(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks nobody to confirm the job of a client of the person, and offers to charge it', async () => {
    bookings = [booking('b-1', { origin: 'own', client_id: null, provider_client_id: 'cli-1', status: 'in_progress' })];
    renderPro('/pro/agenda');
    await screen.findByRole('button', { name: t.terminar });
    await press(t.terminar);
    await userEvent.click(dialog().getByRole('button', { name: t.terminarSim }));
    const ended = within((await screen.findByText(t.terminado)).closest('[role="status"]') as HTMLElement);
    expect(ended.getByRole('link', { name: t.cobrar })).toHaveAttribute('href', '/pro/cobrancas?atendimento=b-1');
  });

  it('gives a way to a person when the job is paid, because it can no longer be canceled here', async () => {
    bookings = [booking('b-1')];
    renderPro('/pro/agenda');
    const list = await jobs();
    expect(list.queryByRole('button', { name: t.cancelar })).not.toBeInTheDocument();
    const help = list.getByRole('link', { name: 'Atendimento ao cliente' });
    expect(help).not.toBeVisible();
    await userEvent.click(list.getByText(simples.agenda.outrasOpcoes));
    expect(help).toBeVisible();
    expect(list.getByText(t.naoPodeIr)).toBeVisible();
    expect(help).toHaveAttribute('href', '/sac');
  });
});

describe('the other jobs', () => {
  it('asks before starting the job of another day', async () => {
    bookings = [booking('b-1', { period: THURSDAY })];
    renderPro('/pro/agenda');
    await screen.findByRole('button', { name: textos.comecar });
    // Nothing to do today: no button is painted as the main one
    expect(main()).toEqual([]);
    await press(textos.comecar);
    expect(dialog().getByText(`${t.comecarDia('Quinta, 24/12, 14:00 às 16:00')} ${t.comecarVolta}`)).toBeInTheDocument();
    await userEvent.click(dialog().getByRole('button', { name: t.voltar }));
    expect(moves()).toEqual([]);
    await press(textos.comecar);
    await userEvent.click(dialog().getByRole('button', { name: t.comecarSim }));
    expect(await screen.findByText(t.situacao.in_progress)).toBeInTheDocument();
  });

  it('gives one link to the address of a job of the next days, without reading it', async () => {
    bookings = [booking('b-1', { period: THURSDAY })];
    renderPro('/pro/agenda');
    const list = await jobs();
    expect(list.getByRole('link', { name: t.verEndereco })).toHaveAttribute('href', '/atendimentos/b-1');
    expect(fake.rpcCalls.some(call => call.name === 'booking_address')).toBe(false);
    expect(fake.tableCalls.some(call => call.table === 'profiles' && call.columns?.includes('phone') && call.single && call.filters.some(([, , id]) => id === 'cl-1'))).toBe(false);
  });

  it('puts the main button on the request that waits for an answer', async () => {
    bookings = [booking('b-1'), booking('b-2', { status: 'requested', period: THURSDAY })];
    renderPro('/pro/agenda');
    await waitFor(() => expect(main()).toEqual([t.aceitar]));
    await press(t.aceitar);
    await waitFor(() => expect(screen.getByText(t.aceito)).toHaveFocus());
    expect(moves()).toEqual([{ p_booking: 'b-2', p_to: 'accepted', p_reason: null }]);
    expect(await screen.findByText(t.situacao.accepted)).toBeInTheDocument();
  });

  it('refuses a request after a question, without looking for a charge', async () => {
    bookings = [booking('b-2', { status: 'requested' })];
    renderPro('/pro/agenda');
    await screen.findByRole('button', { name: textos.naoPosso });
    await press(textos.naoPosso);
    expect(dialog().getByText(textos.recusarTexto)).toBeInTheDocument();
    await userEvent.click(dialog().getByRole('button', { name: textos.recusarSim }));
    await waitFor(() => expect(screen.getByText(textos.recusado)).toHaveFocus());
    expect(moves()).toEqual([{ p_booking: 'b-2', p_to: 'canceled', p_reason: null }]);
    expect(fake.functionCalls).toEqual([]);
  });

  it('links each job that ended to its page, with the words of the list', async () => {
    bookings = [booking('b-1', { status: 'released', platform_fee_cents: 1500, period: '[2026-12-10T17:00:00Z,2026-12-10T19:00:00Z)' })];
    renderPro('/pro/agenda');
    const past = within(await screen.findByRole('region', { name: 'Anteriores' }));
    expect(past.getByText(t.situacao.released)).toBeInTheDocument();
    expect(past.getByText(/Você recebe R\$\s135,00/)).toBeInTheDocument();
    expect(past.queryByText(/Repasse|Comissão/)).not.toBeInTheDocument();
    expect(past.getByRole('link', { name: simples.agenda.ver })).toHaveAttribute('href', '/atendimentos/b-1');
  });
});

describe('canceling', () => {
  const ask = async () => {
    bookings = [booking('b-1', { status: 'accepted' })];
    renderPro('/pro/agenda');
    const list = await jobs();
    expect(list.getByRole('button', { name: t.cancelar })).not.toBeVisible();
    await userEvent.click(list.getByText(simples.agenda.outrasOpcoes));
    await press(t.cancelar);
    expect(screen.getByText(t.cancelarTitulo)).toHaveFocus();
  };

  it('takes an optional reason, and voids the open charge', async () => {
    await ask();
    expectAccessibleScreen();
    await userEvent.type(screen.getByLabelText(t.cancelarMotivo), 'Fiquei doente');
    await press(t.cancelarSim);
    await waitFor(() => expect(screen.getByText(t.cancelado)).toHaveFocus());
    expect(moves()).toEqual([{ p_booking: 'b-1', p_to: 'canceled', p_reason: 'Fiquei doente' }]);
    expect(fake.functionCalls).toEqual([{ name: 'payments-void', body: { booking_id: 'b-1' } }]);
  });

  it('can be given up', async () => {
    await ask();
    await press(t.voltar);
    expect(screen.getByRole('button', { name: t.cancelar })).toBeInTheDocument();
    expect(moves()).toEqual([]);
  });

  it('says when the charge could not be canceled right away', async () => {
    fake.functionsHandlers['payments-void'] = () => functionError(502, 'upstream_error');
    await ask();
    await press(t.cancelarSim);
    expect(await screen.findByText(`${t.cancelado} A cobrança em aberto será cancelada em breve.`)).toBeInTheDocument();
  });

  it('keeps the reason typed when the connection fails, and says so next to the button', async () => {
    await ask();
    const works = fake.rpcs.transition_booking;
    fake.rpcs.transition_booking = () => ({ data: null, error: { message: 'Failed to fetch' } });
    await userEvent.type(screen.getByLabelText(t.cancelarMotivo), 'Fiquei doente');
    await press(t.cancelarSim);
    expect((await jobs()).getByRole('alert')).toBeInTheDocument();
    expect(screen.getByLabelText(t.cancelarMotivo)).toHaveValue('Fiquei doente');
    fake.rpcs.transition_booking = works;
    await press(t.cancelarSim);
    expect(await screen.findByText(t.cancelado)).toBeInTheDocument();
  });
});

describe('a change the database refuses', () => {
  it('is explained on the card, and the button stays', async () => {
    bookings = [booking('b-1')];
    fake.rpcs.transition_booking = () => ruleError('invalid_transition');
    renderPro('/pro/agenda');
    await screen.findByRole('button', { name: textos.comecar });
    await press(textos.comecar);
    expect(await (await jobs()).findByRole('alert')).toHaveTextContent('Esta mudança de situação não é permitida agora');
    expect(screen.getByRole('button', { name: textos.comecar })).toBeEnabled();
  });

  it('does not make the job vanish when the client canceled it in the meantime', async () => {
    bookings = [booking('b-1')];
    fake.rpcs.transition_booking = () => {
      bookings = [booking('b-1', { status: 'canceled' })];
      return ruleError('invalid_transition');
    };
    renderPro('/pro/agenda');
    await screen.findByRole('button', { name: textos.comecar });
    await press(textos.comecar);
    await waitFor(() => expect(screen.getByText(t.mudou(t.situacao.canceled))).toHaveFocus());
    expect((await jobs()).queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  });
});

// Audit finding 15: the agenda said "Começar" to who had nowhere to receive, and the home asked for the account
describe('the payment', () => {
  it('asks where to receive with the words of the home, before anything else', async () => {
    account = null;
    bookings = [booking('b-1', { status: 'accepted' })];
    renderPro('/pro/agenda');
    const list = await jobs();
    expect(list.getByText(inicio.passos.receber.texto)).toBeInTheDocument();
    expect(list.getByRole('link', { name: inicio.passos.receber.botao })).toHaveAttribute('href', '/pro/ganhos#recebimento');
    expect(main()).toEqual([inicio.passos.receber.botao]);
    // paymentGate.ts: who cannot be paid in the app has no payment to wait for
    expect(list.queryByText(textos.esperaPagamento)).not.toBeInTheDocument();
    expect(list.getByRole('button', { name: textos.comecar })).toBeInTheDocument();
  });

  it('asks for nothing while no account can be opened, and the job starts with one tap (DD258)', async () => {
    receiving.open = false;
    account = null;
    bookings = [booking('b-1', { status: 'accepted' })];
    renderPro('/pro/agenda');
    const list = await jobs();
    await userEvent.click(list.getByRole('button', { name: textos.comecar }));
    await waitFor(() => expect(fake.rpcCalls.filter(call => call.name === 'transition_booking').map(call => call.args)).toEqual([{ p_booking: 'b-1', p_to: 'in_progress', p_reason: null }]));
    expect(screen.queryByText(inicio.passos.receber.texto)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: inicio.passos.receber.botao })).not.toBeInTheDocument();
    expect(screen.queryByText(textos.esperaPagamento)).not.toBeInTheDocument();
  });

  it('does not ask again for the data that is already in analysis', async () => {
    account = { status: 'pending_kyc', created_at: new Date().toISOString() };
    bookings = [booking('b-1', { status: 'accepted' })];
    renderPro('/pro/agenda');
    const list = await jobs();
    expect(list.getByText(inicio.passos.receber.emAnalise)).toBeInTheDocument();
    expect(screen.queryByText(inicio.passos.receber.texto)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: inicio.passos.receber.botao })).not.toBeInTheDocument();
    // The client cannot pay yet, so the job does not wait for the payment
    expect(list.getByRole('button', { name: textos.comecar })).toBeInTheDocument();
  });

  // payments-create charges an accepted booking only: one tap here would close the way to pay that was just offered
  it('says what is lost before starting, today, a job that the client cannot pay yet', async () => {
    account = null;
    bookings = [booking('b-1', { status: 'accepted' })];
    renderPro('/pro/agenda');
    await screen.findByRole('button', { name: textos.comecar });
    await press(textos.comecar);
    expect(dialog().getByText(t.comecarSemPagar)).toBeInTheDocument();
    await userEvent.click(dialog().getByRole('button', { name: t.voltar }));
    expect(moves()).toEqual([]);
    await press(textos.comecar);
    await userEvent.click(dialog().getByRole('button', { name: t.comecarSim }));
    expect(await screen.findByText(t.situacao.in_progress)).toBeInTheDocument();
    expect(moves()).toEqual([{ p_booking: 'b-1', p_to: 'in_progress', p_reason: null }]);
    // Nothing more to pay in the app, so nothing more to ask for
    expect(screen.queryByText(inicio.passos.receber.texto)).not.toBeInTheDocument();
  });

  it('waits for the payment once there is an account, and shows "Começar" when it arrives', async () => {
    bookings = [booking('b-1', { status: 'accepted' })];
    renderPro('/pro/agenda');
    const list = await jobs();
    expect(list.getByText(textos.esperaPagamento)).toBeInTheDocument();
    expect(list.queryByRole('button', { name: textos.comecar })).not.toBeInTheDocument();
    expect(list.queryByText(inicio.passos.receber.texto)).not.toBeInTheDocument();
    bookings = [booking('b-1')];
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(await list.findByRole('button', { name: textos.comecar })).toBeInTheDocument();
  });

  it('asks for no account while there is nothing to receive', async () => {
    account = null;
    bookings = [booking('b-1', { origin: 'own', client_id: null, status: 'accepted' }), booking('b-2', { status: 'requested', period: THURSDAY })];
    renderPro('/pro/agenda');
    await jobs();
    expect(screen.queryByText(inicio.passos.receber.texto)).not.toBeInTheDocument();
  });
});

// Audit finding 12: /pro sent to the agenda, the agenda to the requests, and the requests back to /pro
describe('without jobs', () => {
  const order = () => screen.getAllByRole('heading', { level: 2 }).map(item => item.textContent).filter(text => text === h.titulo || text === simples.agenda.proximos);

  it.each([
    ['in review', 'pending_review'],
    ['approved', 'approved'],
  ])('%s and without hours, starts by the hours and does not send away', async (_name, status) => {
    provider = providerRow({ status });
    availability = [];
    renderPro('/pro/agenda');
    expect(await screen.findByText(simples.agenda.aparecem)).toBeInTheDocument();
    expect(order()).toEqual([h.titulo, simples.agenda.proximos]);
    expect(main()).toEqual([h.uteis]);
    expect((await jobs()).queryByRole('link')).not.toBeInTheDocument();
    expectAccessibleScreen();
  });

  it('in review and with hours, still sends nobody to the requests', async () => {
    provider = providerRow({ status: 'pending_review' });
    renderPro('/pro/agenda');
    expect(await screen.findByText(simples.agenda.aparecem)).toBeInTheDocument();
    expect(order()).toEqual([simples.agenda.proximos, h.titulo]);
    expect((await jobs()).queryByRole('link')).not.toBeInTheDocument();
  });

  it('approved and with hours, sends to the requests', async () => {
    renderPro('/pro/agenda');
    const list = await jobs();
    expect(list.getByText(simples.agenda.nenhum)).toBeInTheDocument();
    expect(list.getByRole('link', { name: simples.agenda.verPedidos })).toHaveAttribute('href', '/pro/pedidos');
    expect(order()).toEqual([simples.agenda.proximos, h.titulo]);
  });

  it('saves the first hours with one tap, keeps everything in place and leads to the next step', async () => {
    availability = [];
    renderPro('/pro/agenda#horarios');
    // The button of the home comes straight to the hours, with the focus there
    await waitFor(() => expect(screen.getByRole('heading', { name: h.titulo })).toHaveFocus());
    await press(h.uteis);
    await waitFor(() => expect(screen.getByText(h.salvo).closest('[role="status"]')).toHaveFocus());
    expect(await screen.findByText('Segunda a sexta, 8h às 18h')).toBeInTheDocument();
    expect(order()).toEqual([h.titulo, simples.agenda.proximos]);
    expect(screen.getByRole('link', { name: h.proximoPasso })).toHaveAttribute('href', '/pro');
    expect(screen.queryByRole('button', { name: h.uteis })).not.toBeInTheDocument();
  });

  it('says that the hours picked one by one are saved', async () => {
    renderPro('/pro/agenda');
    await screen.findByText('Segunda a sexta, 8h às 18h');
    await press(h.mudar);
    await press(h.escolher);
    await press(h.pronto);
    expect(screen.getByText(h.salvo)).toBeInTheDocument();
    // Who only changes the hours is not in the middle of the first steps
    expect(screen.queryByRole('link', { name: h.proximoPasso })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: h.mudar })).toBeInTheDocument();
  });
});

describe('the trip to the job', () => {
  const trip = { name: 'Conferir deslocamento' };

  it('is offered under the options while the rides are open', async () => {
    fake.rpcs.ride_network_open = () => ok(true);
    bookings = [booking('b-1')];
    renderPro('/pro/agenda');
    expect(await screen.findByRole('button', trip)).not.toBeVisible();
  });

  it('is not offered while they are closed', async () => {
    bookings = [booking('b-1')];
    renderPro('/pro/agenda');
    await jobs();
    await waitFor(() => expect(fake.rpcCalls.some(call => call.name === 'ride_network_open')).toBe(true));
    expect(screen.queryByRole('button', trip)).not.toBeInTheDocument();
  });
});

it('speaks of no team shift to who is in no team', async () => {
  renderPro('/pro/agenda');
  await screen.findByText(simples.maisOpcoes);
  expect(document.body).not.toHaveTextContent(/plant(ão|ões)/i);
});

it('tries again when the agenda could not be read', async () => {
  fake.tables.bookings = () => ({ data: null, error: { message: 'Failed to fetch' } });
  renderPro('/pro/agenda');
  await screen.findByRole('alert');
  fake.tables.bookings = () => ok([booking('b-1')]);
  await userEvent.click(screen.getByRole('button', { name: /Tentar/ }));
  expect(await screen.findByRole('heading', { name: 'Hoje, 14:00 às 16:00' })).toBeInTheDocument();
});
