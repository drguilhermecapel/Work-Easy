import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fim } from '../../../copy/corrida/fim';
import { pagar as t } from '../../../copy/corrida/pagar';
import { pix } from '../../../copy/corrida/pix';
import { embarque, viagem } from '../../../copy/corrida/tela';
import { expectAccessibleScreen } from '../../a11y/contract';
import { rideScreenState } from '../../../pages/mobilidade/rideScreenState';
import { openNetwork } from './network';

// Plan CP-10: the Pix of the finished ride with nothing to tap, and the screen moves on by itself when it is paid.
const state = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  rpcs: [] as string[],
  asked: [] as { name: string; body: unknown }[],
  checkout: (() => Promise.resolve({})) as () => Promise<unknown>,
}));
vi.mock('../../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../../lib/liveInbox', () => ({ listenInbox: () => () => undefined }));
vi.mock('../../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../services/client')>()),
  db: () => ({
    from: () => { const q = { select: () => q, eq: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data: { granted: true }, error: null }) }; return q; },
    rpc: async (name: string) => {
      state.rpcs.push(name);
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
await import('../../../components/mobility/screen/RideTripStep');

const LEG = 'corrida-paga';
const PIX = { payload: '00020126ficticio-codigo-pix', image: 'aW1hZ2Vt' };
const board = (extra: object = {}, status = 'completed') => ({
  enabled: true, quote_enabled: true, dispatch_enabled: true, simulation: false, areas: [], driver: null, quotes: [], reviews: [], offers: [], unpaid_leg: LEG,
  rides: [{ id: 'r1', passenger_id: 'eu', booking_id: null, scheduled_at: null, kind: 'instant', status,
    legs: [{ id: LEG, seq: 1, status, driver_id: 'm', payer: 'passenger', can_cancel: false, origin: 'A', destination: 'B', fare_cents: 2350 }] }],
  ...extra,
});
const payment = (value: string, extra: object = {}) => ({ state: value, amount_cents: 2350, refunded_cents: 0, invoice_url: null, ...extra });
const reads = () => state.rpcs.filter(name => name === 'ride_live_payment_view').length;
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tap = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await pass(0); };
const open = async () => {
  const view = render(<MemoryRouter><RideScreen guest={false} offlineDemo={false} userId="eu" network={openNetwork} destination="" legacy={() => <p>Página completa</p>} /></MemoryRouter>);
  await act(async () => { await vi.dynamicImportSettled(); });
  await pass(0);
  return view;
};
let hidden = false;
const copied = vi.fn();
const settle = () => {
  state.answers.ride_live_payment_view = payment('settling');
  state.answers.ride_dashboard = board({ unpaid_leg: null });
};

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z') });
  hidden = false;
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (hidden ? 'hidden' : 'visible'));
  copied.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { clipboard: { writeText: copied } }));
  Object.assign(state, { rpcs: [], asked: [], checkout: async () => ({ state: 'pending', pix: PIX }) });
  state.answers = { ride_dashboard: board(), ride_live_payment_view: payment('available'), ride_sandbox_payment_view: payment('available') };
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('goes from the end of the trip to the Pix without a tap', async () => {
  state.answers.ride_dashboard = board({ unpaid_leg: null }, 'boarded');
  state.answers.ride_trip_view = { status: 'boarded', eta: null, arrived_at: null, simulation: false, driver: null, share: null };
  await open();
  expect(state.asked).toHaveLength(0);
  state.answers.ride_trip_view = { ...(state.answers.ride_trip_view as object), status: 'completed' };
  state.answers.ride_dashboard = board();
  await pass(16_000);
  expect(screen.getByRole('heading', { name: t.titulo })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: pix.qrAlt })).toHaveAttribute('src', 'data:image/png;base64,aW1hZ2Vt');
  expect(state.asked).toEqual([{ name: 'ride-live-checkout', body: { leg_id: LEG } }]);
});

it('copies the code, shows the value and keeps to the accessible contract', async () => {
  const { container } = await open();
  expect(screen.getByText('R$ 23,50', { normalizer: text => text.replace(/\u00a0/g, ' ') })).toBeInTheDocument();
  expect(screen.getByLabelText(pix.codigo)).toHaveValue(PIX.payload);
  expect(screen.queryByText(t.teste)).toBeNull();
  await tap(pix.copiar);
  expect(copied).toHaveBeenCalledWith(PIX.payload);
  expect(screen.getByText(pix.copiado)).toBeInTheDocument();
  copied.mockRejectedValue(new Error('recusado'));
  await tap(pix.copiar);
  expect(screen.getByText(pix.naoCopiou)).toBeInTheDocument();
  expectAccessibleScreen(container);
});

it('moves on by itself when the payment arrives, and then to a new ride', async () => {
  await open();
  settle();
  await pass(5_000);
  await pass(0);
  expect(screen.getByText(fim.confirmado)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: fim.titulo })).toHaveFocus();
  expect(screen.queryByRole('button', { name: pix.copiar })).toBeNull();
  // No other reading, and the provider was asked only once
  const before = reads();
  await pass(60_000);
  expect(reads()).toBe(before);
  expect(state.asked).toHaveLength(1);
  await tap(fim.outra);
  expect(screen.queryByRole('region', { name: fim.regiao })).toBeNull();
  expect(screen.getByRole('button', { name: 'Suas viagens' })).toBeInTheDocument();
});

it('goes on to the end of the trip after paying, and comes back from the help before it', async () => {
  await open();
  await tap(t.ajuda);
  expect(screen.getByText('Página completa')).toBeInTheDocument();
  await tap(viagem.voltarPagamento);
  await pass(0);
  expect(screen.getByRole('button', { name: pix.copiar })).toBeInTheDocument();
  settle();
  await pass(5_000);
  await pass(0);
  expect(screen.queryByText('Página completa')).toBeNull();
  expect(screen.getByRole('heading', { name: fim.titulo })).toBeInTheDocument();
});

it('reads only while the screen is in sight, and stops after 15 minutes', async () => {
  await open();
  hidden = true;
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  const away = reads();
  await pass(60_000);
  expect(reads()).toBe(away);
  hidden = false;
  act(() => { document.dispatchEvent(new Event('visibilitychange')); });
  await pass(0);
  expect(reads()).toBe(away + 1);
  await pass(15 * 60_000);
  const end = reads();
  await pass(5 * 60_000);
  expect(reads()).toBe(end);
  expect(screen.getByText(t.parou)).toBeInTheDocument();
  // The tap asks the provider itself, for a notice that never came, and the watch starts again
  await tap(t.jaPaguei);
  expect(state.asked).toHaveLength(2);
  expect(screen.getByText(t.aindaNao)).toBeInTheDocument();
  const again = reads();
  await pass(5_000);
  expect(reads()).toBe(again + 1);
  state.checkout = async () => ({ state: 'paid' });
  await tap(t.jaPaguei);
  await pass(0);
  expect(screen.getByText(fim.confirmado)).toBeInTheDocument();
});

it('leaves the page of the invoice when the code does not come', async () => {
  state.checkout = async () => ({ state: 'pending', pix: null });
  state.answers.ride_live_payment_view = payment('pending', { invoice_url: 'https://www.asaas.com/i/abc' });
  await open();
  expect(screen.getByText(t.semCodigo)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: t.fatura })).toHaveAttribute('href', 'https://www.asaas.com/i/abc');
  state.answers.ride_live_payment_view = payment('pending', { invoice_url: 'https://outro.invalid/i/abc' });
  state.checkout = async () => ({ state: 'pending', pix: PIX });
  await tap(t.denovo);
  expect(screen.queryByRole('link', { name: t.fatura })).toBeNull();
  expect(screen.getByRole('button', { name: pix.copiar })).toBeInTheDocument();
});

it('tries again after a failure, without saying that nothing was received', async () => {
  state.checkout = () => Promise.reject(new Error('ride_psp_unknown'));
  await open();
  expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
  await tap(t.jaPaguei);
  expect(screen.queryByText(t.aindaNao)).toBeNull();
  // A fault of ours does not close the way to another ride
  expect(screen.queryByText(t.segura)).toBeNull();
  expect(screen.getByRole('button', { name: t.outra })).toBeInTheDocument();
  state.checkout = async () => ({ state: 'pending', pix: PIX });
  await tap(t.denovo);
  expect(screen.getByRole('button', { name: pix.copiar })).toBeInTheDocument();
});

it('does not ask to pay again what the team is checking', async () => {
  state.checkout = async () => ({ state: 'review' });
  await open();
  expect(screen.getByRole('heading', { name: t.conferencia })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: pix.copiar })).toBeNull();
  state.answers.ride_dashboard = board({ unpaid_leg: null });
  await tap(t.outra);
  expect(screen.getByRole('button', { name: 'Suas viagens' })).toBeInTheDocument();
});

it('sends a ride paid another way to its full page, and says when it is only a test', async () => {
  delete state.answers.ride_live_payment_view;
  const first = await open();
  expect(state.asked).toHaveLength(0);
  await tap(t.verPagamento);
  expect(screen.getByText('Página completa')).toBeInTheDocument();
  first.unmount();
  state.answers.ride_dashboard = board({ simulation: true });
  await open();
  expect(state.asked[0].name).toBe('ride-sandbox-checkout');
  expect(screen.getByText(t.teste)).toBeInTheDocument();
});

it('comes after a ride under way and before a new price', () => {
  const at = (dashboard: object, paidLeg?: string) => rideScreenState({ guest: false, offlineDemo: false, userId: 'eu', dashboard: dashboard as never, paidLeg });
  expect(at(board())).toBe('pagar');
  expect(at(board({}, 'boarded'))).toBe('em_viagem');
  expect(at(board({ enabled: false }))).toBe('pagar');
  expect(at(board(), LEG)).toBe('com_rede');
  expect(at(board({ unpaid_leg: null }))).toBe('com_rede');
  expect(embarque.pixAberto).toMatch(/Pix/);
});
