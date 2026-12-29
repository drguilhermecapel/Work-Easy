import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { documento, fim as t, gorjeta, historico } from '../../../copy/corrida/fim';
import { pagar } from '../../../copy/corrida/pagar';
import { pix } from '../../../copy/corrida/pix';
import { preco, viagem } from '../../../copy/corrida/tela';
import { ajuda } from '../../../copy/corrida/ajuda';
import { expectAccessibleScreen } from '../../a11y/contract';
import { simpleSecondaryButton } from '../../../components/ui/classes';
import { openNetwork } from './network';

// Plan CP-11: stars, tip, receipt and list of trips on the ride screen, with nothing to open first.
const state = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  rpcs: [] as { name: string; args: Record<string, unknown> }[],
  asked: [] as { name: string; body: unknown }[],
  checkout: (() => Promise.resolve({})) as () => Promise<unknown>,
}));
vi.mock('../../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../../lib/liveInbox', () => ({ listenInbox: () => () => undefined }));
vi.mock('../../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../services/client')>()),
  db: () => ({
    from: () => { const q = { select: () => q, eq: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data: { granted: true }, error: null }) }; return q; },
    rpc: async (name: string, args: Record<string, unknown>) => {
      state.rpcs.push({ name, args });
      const answer = state.answers[name] ?? null;
      return answer instanceof Error ? { data: null, error: { message: answer.message } } : { data: answer, error: null };
    },
  }),
  invokeFunction: (name: string, body: unknown) => {
    if (!name.endsWith('-checkout')) return new Promise(() => undefined);
    state.asked.push({ name, body });
    return state.checkout();
  },
}));
vi.mock('../../../components/mobility/RideCityMap', () => ({ default: () => <figure /> }));
const { default: RideScreen } = await import('../../../pages/mobilidade/RideScreen');
await import('../../../components/mobility/screen/RidePayStep');
await import('../../../components/mobility/screen/RideEndStep');
await import('../../../components/mobility/screen/RideHistory');

const LEG = 'viagem-1';
const PIX = { payload: '00020126ficticio-codigo-pix', image: null };
const leg = (id: string, extra: object = {}) => ({ id, seq: 1, status: 'completed', driver_id: 'm', payer: 'passenger', can_cancel: false,
  pickup_at: '2026-12-20T15:00:00Z', origin: 'Saúde', destination: 'Moema', fare_cents: 2350, ...extra });
const ride = (id: string, extra: object = {}, of: object = {}) => ({ id: 'r-' + id, passenger_id: 'eu', in_my_journeys: true, booking_id: null, scheduled_at: null,
  kind: 'instant', status: 'completed', legs: [leg(id, extra)], ...of });
const board = (extra: object = {}) => ({ enabled: true, quote_enabled: true, dispatch_enabled: true, simulation: false, areas: [], driver: null, quotes: [], reviews: [],
  offers: [], unpaid_leg: null, rides: [ride(LEG)], ...extra });
const receipt = (money: object | null = {}, extra: object = {}) => ({ id: LEG, issued_at: '2026-12-20T15:30:00Z', simulation: false, role: 'passenger',
  money: money && { fare_cents: 2350, extras_cents: 0, reversed_cents: 0, final_cents: 2350, paid_cents: 2350, due_cents: 0, ...money },
  journey: { origin: 'Rua A, 10', destination: 'Rua B, 20', origin_point: { lat: -23.61111, lng: -46.63333 }, destination_point: null, driver_name: 'Bruna Exemplo', driver_number: '1', vehicle_category: 'sedan',
    vehicle_model: 'Modelo', vehicle_plate: 'ABC1D23', boarded_at: '2026-12-20T15:05:00Z', ended_at: '2026-12-20T15:25:00Z', meters: 4000, quoted_meters: 4100, quoted_minutes: 20, points: [] }, ...extra });
const after = (extra: object = {}) => ({ can_rate: true, stars: null, document: receipt(), ...extra });
const order = (component: string, status: string, extra: object = {}) => ({ id: component + '-1', leg_id: LEG, component, method: 'pix', total: component === 'tip' ? 1000 : 2350, extras: 0,
  commission: 0, received: 0, refunded: 0, status, invoice: null, mine: true, can_invite: false, can_report_cash: false, benefit: 0, benefit_returned: 0, receipts: [], cases: [], ...extra });
const desk = (orders: object[], extra: object = {}) => ({ environment: 'live', methods: ['pix', 'tips'], can_open: false, has_plan: true, wait: null, orders, operator: false, invites: [], benefits: [], wallet: null, ...extra });
const calls = (name: string) => state.rpcs.filter(call => call.name === name);
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tap = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await pass(0);
  await act(async () => { await vi.dynamicImportSettled(); });
  await pass(0);
};
const plain = (text: string) => text.replace(/\u00a0/g, ' ');
const open = async () => {
  const view = render(<MemoryRouter><RideScreen guest={false} offlineDemo={false} userId="eu" network={openNetwork} destination="" legacy={() => <p>Página completa</p>} /></MemoryRouter>);
  await act(async () => { await vi.dynamicImportSettled(); });
  await pass(0);
  return view;
};
/** From the list of trips to one of them. */
const openTrip = async () => {
  const view = await open();
  await tap(preco.minhasCorridas);
  await tap(/Saúde → Moema/);
  return view;
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z') });
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } }));
  Object.assign(state, { rpcs: [], asked: [], checkout: async () => ({ state: 'pending', pix: PIX }) });
  state.answers = { ride_dashboard: board(), ride_aftercare: after() };
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('stars and receipt', () => {
  it('one tap on a star records it and thanks', async () => {
    const { container } = await openTrip();
    expectAccessibleScreen(container);
    await tap('4 estrelas');
    expect(calls('ride_rate').map(call => call.args)).toEqual([{ p_leg: LEG, p_stars: 4 }]);
    expect(screen.getByText(t.obrigado)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '5 estrelas' })).toBeNull();
    expect(screen.getByRole('img', { name: 'Nota 4 de 5' })).toBeInTheDocument();
  });

  it('a refused star can be tapped again, and one given elsewhere is shown', async () => {
    await openTrip();
    state.answers.ride_rate = new Error('internal');
    await tap('2 estrelas');
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '5 estrelas' })).toBeEnabled();
    state.answers.ride_rate = new Error('ride_already_rated');
    state.answers.ride_aftercare = after({ stars: 3 });
    await tap('5 estrelas');
    expect(screen.getByRole('img', { name: 'Nota 3 de 5' })).toBeInTheDocument();
  });

  it('the plain receipt has streets and one word on the payment, without degrees or ledger lines', async () => {
    const { container } = await openTrip();
    const text = plain(container.textContent ?? '');
    for (const part of ['R$ 23,50', '20/12/2026 12:25', 'Rua A, 10', 'Rua B, 20', 'Bruna', t.pago]) expect(text).toContain(part);
    expect(text).not.toMatch(/Exemplo|-23[.,]6|°|Estornos|comissão|Consultar recibo/i);
    await tap(t.detalhes);
    const document = screen.getByRole('article', { name: 'Documento da viagem' });
    expect(document).toHaveTextContent('Estornos e reversões');
    expect(within(document).getByRole('heading', { name: documento.recibo })).toBeInTheDocument();
    expect(document).not.toHaveTextContent(/trecho|conciliação/i);
    await tap(t.esconder);
    expect(screen.queryByRole('article')).toBeNull();
  });

  it.each([
    ['refunded', { reversed_cents: 2350, final_cents: 0, paid_cents: 0 }, t.devolvido],
    ['part refunded', { reversed_cents: 350, final_cents: 2000, paid_cents: 2000 }, t.parteDevolvida],
    ['being checked', { paid_cents: 0, due_cents: 2350, pending: true }, t.conferencia],
    ['with an open tip', { due_cents: 1000 }, t.pago],
  ])('says how the payment is: %s', async (_, money, words) => {
    state.answers.ride_aftercare = after({ document: receipt(money) });
    await openTrip();
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.verPagamento })).toBeNull();
  });

  it('what is not paid opens the full page and comes back', async () => {
    state.answers.ride_aftercare = after({ document: receipt({ paid_cents: 0, due_cents: 2350 }) });
    await openTrip();
    expect(screen.getByText(t.faltaPagar)).toBeInTheDocument();
    await tap(t.verPagamento);
    expect(screen.getByText('Página completa')).toBeInTheDocument();
    await tap(viagem.voltarResumo);
    expect(screen.getByText(t.faltaPagar)).toBeInTheDocument();
  });

  it('a ride somebody else pays shows no value', async () => {
    state.answers.ride_aftercare = after({ document: receipt(null, { paid_by_other: true }) });
    const { container } = await openTrip();
    expect(screen.getByText(t.outraPessoa)).toBeInTheDocument();
    expect(container.textContent).not.toContain('R$');
  });

  it('asks for help in place', async () => {
    await openTrip();
    await tap(ajuda.botao);
    expect(screen.getByRole('button', { name: ajuda.pedir })).toBeInTheDocument();
  });

  it('a failed read offers another try', async () => {
    state.answers.ride_aftercare = new Error('internal');
    await openTrip();
    state.answers.ride_aftercare = after();
    await tap(t.denovo);
    expect(screen.getByRole('button', { name: '5 estrelas' })).toBeInTheDocument();
  });
});

describe('tip', () => {
  it('shows only where the server allows it and the fare is paid', async () => {
    const buttons = () => screen.queryAllByRole('button', { name: /^Gorjeta de/ }).length;
    for (const [answer, count] of [
      [null, 0], [desk([order('fare', 'paid')], { methods: ['pix'] }), 0], [desk([order('fare', 'pending')]), 0], [new Error('internal'), 0], [desk([order('fare', 'paid')]), 3],
    ] as const) {
      state.answers.ride_order_desk = answer;
      const view = await openTrip();
      expect(buttons()).toBe(count);
      view.unmount();
    }
  });

  it('one tap makes one Pix, and the screen says when it is paid', async () => {
    state.answers.ride_order_desk = desk([order('fare', 'paid')]);
    state.answers.ride_add_order_component = 'tip-1';
    await openTrip();
    expect(screen.getByText(gorjeta.titulo('Bruna'))).toBeInTheDocument();
    const ten = screen.getByRole('button', { name: /Gorjeta de R\$\s10,00/ });
    state.answers.ride_order_desk = desk([order('fare', 'paid'), order('tip', 'pending')]);
    fireEvent.click(ten);
    fireEvent.click(ten);
    await pass(0);
    await pass(0);
    expect(calls('ride_add_order_component')).toHaveLength(1);
    expect(calls('ride_add_order_component')[0].args).toMatchObject({ p_leg: LEG, p_component: 'tip', p_cents: 1000, p_method: 'pix' });
    expect(state.asked).toEqual([{ name: 'ride-order-checkout', body: { leg_id: 'tip-1' } }]);
    expect(screen.getByLabelText(pix.codigo)).toHaveValue(PIX.payload);
    expectAccessibleScreen();
    state.answers.ride_order_desk = desk([order('fare', 'paid'), order('tip', 'paid')]);
    await pass(5_000);
    expect(screen.getByText(/Gorjeta de R\$\s10,00 recebida/)).toBeInTheDocument();
    const reads = calls('ride_order_desk').length;
    await pass(60_000);
    expect(calls('ride_order_desk')).toHaveLength(reads);
  });

  it('a lost answer repeats the same request, and a tip left open can be shown again', async () => {
    state.answers.ride_order_desk = desk([order('fare', 'paid')]);
    state.answers.ride_add_order_component = 'tip-1';
    state.checkout = () => Promise.reject(new Error('ride_psp_unknown'));
    const view = await openTrip();
    await tap(/Gorjeta de R\$\s5,00/);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await tap(/Gorjeta de R\$\s5,00/);
    const keys = calls('ride_add_order_component').map(call => call.args.p_key);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(1);
    view.unmount();
    state.checkout = async () => ({ state: 'pending', pix: PIX });
    state.answers.ride_order_desk = desk([order('fare', 'paid'), order('tip', 'pending')]);
    await openTrip();
    await tap(/Mostrar o Pix da gorjeta de R\$\s10,00/);
    expect(screen.getByLabelText(pix.codigo)).toHaveValue(PIX.payload);
  });

  it('where a tip is possible, the fare is charged by the order that takes one', async () => {
    state.answers.ride_dashboard = board({ unpaid_leg: LEG });
    state.answers.ride_live_payment_view = { state: 'available', amount_cents: 2350, refunded_cents: 0, invoice_url: null };
    state.answers.ride_order_desk = desk([], { can_open: true, has_plan: false });
    state.answers.ride_open_payment_order = 'fare-1';
    await open();
    await pass(0);
    expect(calls('ride_open_payment_order')[0].args).toEqual({ p_leg: LEG, p_method: 'pix' });
    expect(state.asked).toEqual([{ name: 'ride-order-checkout', body: { leg_id: 'fare-1' } }]);
    expect(screen.getByRole('button', { name: pix.copiar })).toBeInTheDocument();
    expect(screen.getByText(pagar.segura)).toBeInTheDocument();
    state.answers.ride_live_payment_view = null;
    state.answers.ride_dashboard = board();
    state.answers.ride_order_desk = desk([order('fare', 'paid')]);
    await pass(5_000);
    await pass(0);
    expect(screen.getByText(t.confirmado)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^Gorjeta de/ })).toHaveLength(3);
  });
});

describe('list of trips', () => {
  it('has one line for each finished trip, newest first, and one tap opens the receipt', async () => {
    state.answers.ride_dashboard = board({ rides: [
      ride('antiga', { pickup_at: '2026-11-02T15:00:00Z', origin: 'Centro' }), ride(LEG),
      ride('cancelada', { status: 'cancelled', origin: 'Lapa' }), ride('dirigida', { origin: 'Penha' }, { passenger_id: 'outra', in_my_journeys: false }),
    ] });
    const { container } = await open();
    await tap(preco.minhasCorridas);
    expect(screen.getByRole('heading', { name: historico.titulo })).toHaveFocus();
    const rows = within(screen.getByRole('list')).getAllByRole('button').map(row => plain(row.textContent ?? ''));
    expect(rows).toEqual(['20/12/2026 12:00Saúde → MoemaR$ 23,50', '02/11/2026 12:00Centro → MoemaR$ 23,50']);
    expectAccessibleScreen(container);
    await tap(/Centro → Moema/);
    expect(calls('ride_aftercare').at(-1)?.args).toEqual({ p_leg: 'antiga' });
    await tap(t.voltarLista);
    // The scheduled and the cancelled ones show in place (O35)
    await tap(historico.outras);
    expect(screen.getByRole('heading', { name: historico.marcadas })).toHaveFocus();
    expect(screen.getByText(historico.semMarcadas)).toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveTextContent('Lapa → Moema');
    expectAccessibleScreen(container);
    await tap(historico.voltarViagens);
    expect(screen.getByRole('heading', { name: historico.titulo })).toHaveFocus();
  });

  it('a ride with a day set is listed, and changing it opens its page', async () => {
    state.answers.ride_dashboard = board({ rides: [ride('marcada', { status: 'scheduled', pickup_at: '2027-01-04T12:00:00Z', origin: 'Lapa' }, { status: 'scheduled', scheduled_at: '2027-01-04T12:00:00Z', passenger_id: 'outra' })] });
    await open();
    await tap(preco.minhasCorridas);
    await tap(historico.outras);
    expect(screen.getByText('Lapa → Moema')).toBeInTheDocument();
    expect(screen.getByText(historico.semCanceladas)).toBeInTheDocument();
    await tap(historico.mudarMarcadas);
    expect(screen.getByText('Página completa')).toBeInTheDocument();
  });

  it('is honest when empty, and shows long lists in parts', async () => {
    state.answers.ride_dashboard = board({ rides: [] });
    const first = await open();
    await tap(preco.minhasCorridas);
    expect(screen.getByText(historico.vazio)).toBeInTheDocument();
    first.unmount();
    state.answers.ride_dashboard = board({ rides: Array.from({ length: 25 }, (_, n) => ride('v' + n)) });
    await open();
    await tap(preco.minhasCorridas);
    expect(screen.getAllByRole('listitem')).toHaveLength(20);
    await tap(historico.maisViagens);
    expect(screen.getAllByRole('listitem')).toHaveLength(25);
    // Leaving the list is not the main thing to do on it
    expect(screen.getByRole('button', { name: historico.voltar })).toHaveClass(...simpleSecondaryButton.split(' '));
    await tap(historico.voltar);
    expect(screen.queryByRole('heading', { name: historico.titulo })).toBeNull();
  });
});
