import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expectAccessibleScreen } from '../a11y/contract';
import { baseTables, isEq, ok, providerRow, ruleError, signInProvider, type ProFake, type TableCall } from './fake';

vi.mock('../../lib/supabase', async () => {
  const { createProFake } = await import('./fake');
  return { supabase: createProFake(), backendEnabled: true };
});
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  const uiJourneys = { ...original.DEFAULT_SETTINGS.uiJourneys, trabalho: 'opt_in' as const };
  return { ...original, loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys, callNowEnabled: callNow.on }) };
});
const callNow = vi.hoisted(() => ({ on: false }));
const cue = vi.hoisted(() => vi.fn());
vi.mock('../../platform/newOrderCue', () => ({ newOrderCue: cue }));
const steps = vi.hoisted(() => vi.fn());
vi.mock('../../lib/journey', async importOriginal => ({ ...(await importOriginal<object>()), trackStep: steps }));

const { supabase } = await import('../../lib/supabase');
const { renderPro } = await import('./render');
const fake = supabase as unknown as ProFake;

// Plan QT-09: the requests of who works, live, with what needs only a "yes" on top.

const request = (id: string, overrides: Record<string, unknown> = {}) => ({
  id, occupation_slug: 'diarista', neighborhood_id: 'nb-lapa', neighborhood_name: 'Lapa', description: `Faxina ${id}`,
  preferred_dates: 'Sábado de manhã', urgent: false, expires_at: '2030-02-08T12:00:00Z', created_at: '2030-02-01T12:00:00Z',
  proposal_count: 1, my_proposal_id: null, my_proposal_status: null, ...overrides,
});
const booking = (id: string, overrides: Record<string, unknown> = {}) => ({
  id, client_id: null, provider_client_id: null, occupation_slug: 'diarista', period: '[2030-01-15T12:00:00Z,2030-01-15T16:00:00Z)',
  price_cents: 15000, status: 'requested', origin: 'platform', platform_fee_cents: 0, notes: null, canceled_reason: null,
  created_at: '2030-01-01T12:00:00Z', ...overrides,
});

let requests: ReturnType<typeof request>[];
let bookings: ReturnType<typeof booking>[];
let provider: Record<string, unknown>;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ trabalho: 'opt_in' }));
  callNow.on = false;
  cue.mockReset();
  steps.mockReset();
  fake.reset();
  signInProvider(fake);
  requests = [];
  bookings = [];
  provider = providerRow();
  fake.rpcs.open_requests_for_me = () => ok(requests);
  fake.tables = {
    ...baseTables({ provider: providerRow() }),
    providers: () => ok(provider),
    proposals: () => ok([]),
    bookings: (call: TableCall) => ok(bookings.filter(item => isEq(call, 'status', item.status))),
  };
  fake.rpcs.compute_platform_fee = () => ok(1500);
  fake.rpcs.transition_booking = args => {
    bookings = bookings.map(item => (item.id === args?.p_booking ? { ...item, status: args?.p_to as string } : item));
    return ok(args?.p_to);
  };
});
afterEach(() => {
  vi.useRealTimers();
});

const moves = () => fake.rpcCalls.filter(call => call.name === 'transition_booking').map(call => call.args);
/** The person comes back to the tab: the list is read again at once. */
const comeBack = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')));

describe('to accept now', () => {
  it('shows what the person receives and accepts in one tap, once', async () => {
    bookings = [booking('b1')];
    renderPro('/pro/pedidos');
    const card = within((await screen.findByRole('region', { name: 'Para aceitar agora' })) as HTMLElement);
    expect(card.getByText('15/01/2030, 09:00 às 13:00')).toBeInTheDocument();
    expect(await card.findByText(/Você recebe R\$\s135,00/)).toBeInTheDocument();
    expect(card.getByText(/comissão de R\$\s15,00/)).toBeInTheDocument();
    expectAccessibleScreen();
    await userEvent.dblClick(card.getByRole('button', { name: 'Aceitar' }));
    expect(await screen.findByText(/O cliente precisa pagar antes de você começar/)).toBeInTheDocument();
    expect(moves()).toEqual([{ p_booking: 'b1', p_to: 'accepted', p_reason: null }]);
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Para aceitar agora' })).not.toBeInTheDocument());
    expect(steps).toHaveBeenCalledWith('resposta', 'jornada', 'done', { hasAccount: true, uiVersion: 'nova' });
  });

  it('asks before refusing, and says when the answer did not go through', async () => {
    bookings = [booking('b1')];
    fake.rpcs.transition_booking = () => ruleError('slot_unavailable');
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: 'Não posso' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Voltar' }));
    expect(moves()).toEqual([]);
    await userEvent.click(await screen.findByRole('button', { name: 'Aceitar' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    fake.rpcs.transition_booking = () => ok('canceled');
    await userEvent.click(screen.getByRole('button', { name: 'Não posso' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Sim, recusar' }));
    expect(await screen.findByText(/Você recusou este horário/)).toBeInTheDocument();
    expect(moves().at(-1)).toMatchObject({ p_to: 'canceled' });
  });

  it('does not offer to accept while the commission is unknown, and leaves out a time that passed', async () => {
    bookings = [booking('b1'), booking('b2', { period: '[2020-01-15T12:00:00Z,2020-01-15T16:00:00Z)' })];
    fake.rpcs.compute_platform_fee = () => ruleError('not_allowed');
    renderPro('/pro/pedidos');
    expect(await screen.findByText(/Não foi possível verificar a comissão/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Aceitar' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Não posso' })).toHaveLength(1);
  });
});

describe('open requests', () => {
  const titles = () => screen.getAllByText(/^Faxina /).map(item => item.textContent);

  it('puts what arrives on top, marked, with sound, and measures that it was seen', async () => {
    requests = [request('r1')];
    renderPro('/pro/pedidos');
    expect(await screen.findByText('Faxina r1')).toBeInTheDocument();
    expect(cue).not.toHaveBeenCalled();
    await waitFor(() => expect(steps).toHaveBeenCalledWith('resposta', 'pedido_visto', 'done', { hasAccount: true, uiVersion: 'nova' }));
    requests = [request('r1'), request('r2')];
    await comeBack();
    expect(await screen.findByText('Chegou um pedido novo.')).toBeInTheDocument();
    expect(titles()).toEqual(['Faxina r2', 'Faxina r1']);
    expect(screen.getAllByText('Novo')).toHaveLength(1);
    expect(cue).toHaveBeenCalledTimes(1);
    await comeBack();
    expect(cue).toHaveBeenCalledTimes(1);
  });

  it('reads the list again by itself, but not while a price is being written', async () => {
    requests = [request('r1')];
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: 'Mandar o meu preço' }));
    await userEvent.type(screen.getByLabelText('Seu preço (R$)'), '180');
    requests = [];
    await comeBack();
    expect(screen.getByLabelText('Seu preço (R$)')).toHaveValue('180');
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await comeBack();
    expect(await screen.findByText('Nenhum pedido aberto na sua região agora')).toBeInTheDocument();
  });

  it('opens the request of the notice on top and in focus, and says when it is gone', async () => {
    requests = [request('r1'), request('r2')];
    const view = renderPro('/pro/pedidos?pedido=r2');
    const linked = (await screen.findByText('Faxina r2')).closest('li');
    expect(titles()).toEqual(['Faxina r2', 'Faxina r1']);
    // The focus moves in an effect, which may run just after the text shows
    await waitFor(() => expect(linked).toHaveFocus());
    view.unmount();
    renderPro('/pro/pedidos?pedido=r9');
    expect(await screen.findByText(/já foi encerrado ou saiu da sua lista/)).toBeInTheDocument();
  });
});

describe('nothing to answer', () => {
  it('is honest and offers to share the page', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    renderPro('/pro/pedidos');
    const button = await screen.findByRole('button', { name: 'Compartilhar minha página' });
    expect(screen.getByText('Quando chegar, ele aparece aqui sozinho.')).toBeInTheDocument();
    expect(steps).not.toHaveBeenCalledWith('resposta', 'pedido_visto', 'done', expect.anything());
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(button);
    expect(await screen.findByText(/Endereço copiado/)).toBeInTheDocument();
    expect(writeText.mock.calls[0][0]).toContain('/p/ana-souza');
  });

  it('says when the person turned the requests off', async () => {
    provider = providerRow({ accepts_platform_requests: false });
    renderPro('/pro/pedidos');
    expect(await screen.findByRole('link', { name: 'Abrir o meu cadastro' })).toHaveAttribute('href', '/pro/cadastro?ver=tudo');
  });

  it('asks nothing for who is not approved yet', async () => {
    provider = providerRow({ status: 'pending_review' });
    renderPro('/pro/pedidos');
    expect(await screen.findByRole('heading', { name: 'Você ainda não recebe pedidos' })).toBeInTheDocument();
    expect(fake.rpcCalls.filter(call => call.name === 'open_requests_for_me')).toEqual([]);
  });
});

describe('a call for now (plan SC-12)', () => {
  const offer = {
    id: 'o1', request_id: 'r1', occupation_slug: 'diarista', neighborhood_name: 'Lapa', description: 'Faxina r1',
    price_cents: 9000, fee_cents: 900, duration_minutes: 60, expires_at: '2030-02-01T12:05:00Z',
  };
  const accepted = () => fake.rpcCalls.filter(call => call.name === 'accept_request_offer').map(call => call.args);
  let offers: (typeof offer)[];
  beforeEach(() => {
    callNow.on = true;
    offers = [offer];
    requests = [request('r1')];
    fake.rpcs.my_request_offers = () => ok(offers);
  });

  it('comes first, once, with what the person receives, and one tap accepts with the arrival', async () => {
    fake.rpcs.accept_request_offer = () => {
      offers = [];
      requests = [];
      return ok('b9');
    };
    renderPro('/pro/pedidos');
    const card = within((await screen.findByRole('region', { name: 'Chamando agora' })) as HTMLElement);
    expect(card.getByText(/Você recebe R\$\s81,00/)).toBeInTheDocument();
    expect(card.getByText(/comissão de R\$\s9,00/)).toBeInTheDocument();
    expect(screen.getAllByText('Faxina r1')).toHaveLength(1);
    expectAccessibleScreen();
    await userEvent.dblClick(card.getByRole('button', { name: 'Aceitar e chegar em até 1 hora' }));
    expect(await screen.findByText(/O serviço é seu/)).toBeInTheDocument();
    expect(accepted()).toEqual([{ p_offer: 'o1', p_arrival_minutes: 60 }]);
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Chamando agora' })).not.toBeInTheDocument());
  });

  it('says when someone else was first', async () => {
    fake.rpcs.accept_request_offer = () => ruleError('request_not_open');
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: 'Aceitar e chegar em até 30 minutos' }));
    expect(await screen.findByText(/não está mais aberto/)).toBeInTheDocument();
  });

  it('a refusal gives the ordinary request back', async () => {
    fake.rpcs.decline_request_offer = () => {
      offers = [];
      return ok(null);
    };
    renderPro('/pro/pedidos');
    await userEvent.click(await screen.findByRole('button', { name: 'Não posso' }));
    expect(await screen.findByRole('button', { name: 'Mandar o meu preço' })).toBeInTheDocument();
  });

  it('is not asked with the switch off', async () => {
    callNow.on = false;
    renderPro('/pro/pedidos');
    expect(await screen.findByText('Faxina r1')).toBeInTheDocument();
    expect(fake.rpcCalls.some(call => call.name === 'my_request_offers')).toBe(false);
  });
});
