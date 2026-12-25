import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { busca as t } from '../../../copy/corrida/busca';
import { caminho } from '../../../copy/corrida/caminho';
import { preco, viagem } from '../../../copy/corrida/tela';
import { expectAccessibleScreen } from '../../a11y/contract';
import { simpleButton, simpleSecondaryButton } from '../../../components/ui/classes';
import { openNetwork } from './network';

// Plan CP-06: the wait for a driver never leaves the person without an answer or a way out.
type Rpc = { name: string; args?: Record<string, unknown> };
const state = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  rpcs: [] as unknown[],
  requests: [] as Record<string, unknown>[],
  request: (() => Promise.resolve({})) as () => Promise<unknown>,
  live: false,
  listener: null as null | { onChange: () => void; onLive: (live: boolean) => void },
}));
vi.mock('../../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../../lib/liveInbox', () => ({
  listenInbox: (_user: string, listener: { onChange: () => void; onLive: (live: boolean) => void }) => {
    state.listener = listener;
    listener.onLive(true);
    return () => { state.listener = null; };
  },
}));
vi.mock('../../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../../config/features')>();
  return { ...original, loadPublicSettings: async () => ({ ...original.DEFAULT_SETTINGS, liveUpdatesEnabled: state.live }) };
});
vi.mock('../../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../services/client')>()),
  db: () => ({
    from: () => { const q = { select: () => q, eq: () => q, order: () => q, limit: () => q, maybeSingle: async () => ({ data: { granted: true }, error: null }) }; return q; },
    rpc: async (name: string, args?: Record<string, unknown>) => {
      state.rpcs.push({ name, args });
      const answer = state.answers[name] ?? null;
      return answer instanceof Error ? { data: null, error: { message: answer.message } } : { data: answer, error: null };
    },
  }),
  invokeFunction: (name: string, body: Record<string, unknown>) => {
    if (name !== 'ride-request') return new Promise(() => undefined);
    state.requests.push(body);
    return state.request();
  },
}));
vi.mock('../../../components/mobility/RideCityMap', () => ({ default: () => <figure aria-label="Mapa da viagem" /> }));
const { default: RideScreen } = await import('../../../pages/mobilidade/RideScreen');
// The page loads these steps on demand: load them before the clock is faked
await import('../../../components/mobility/screen/RideSearchingStep');
await import('../../../components/mobility/screen/RideArrivingStep');

const leg = (status: string, extra: object = {}) => ({ id: 'l1', seq: 1, status, driver_id: null, payer: 'passenger', can_cancel: true, origin: 'A', destination: 'B', fare_cents: 2350, ...extra });
const board = (legs: object[] = [leg('requested')]) => ({
  enabled: true, quote_enabled: true, dispatch_enabled: true, simulation: false, areas: [], driver: null, quotes: [], reviews: [], offers: [],
  rides: legs.length ? [{ id: 'r1', passenger_id: 'eu', booking_id: null, scheduled_at: null, kind: 'instant', status: 'requested', legs }] : [],
});
const view = (seconds = 0) => ({
  status: 'requested', seconds, fare_cents: 2350, option: 'comum',
  origin: { label: 'Rua A, 10', lat: -23.61, lng: -46.63 }, destination: { label: 'Rua B, 20', lat: -23.65, lng: -46.64 },
});
const calls = (name: string) => (state.rpcs as Rpc[]).filter(call => call.name === name);
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tap = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await pass(0); };
const open = async () => {
  render(<MemoryRouter><RideScreen guest={false} offlineDemo={false} userId="eu" network={openNetwork} destination="" legacy={() => <p>Acompanhar motorista</p>} /></MemoryRouter>);
  await act(async () => { await vi.dynamicImportSettled(); });
  await pass(0);
};
let hidden = false;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-22T15:00:00Z') });
  hidden = false;
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (hidden ? 'hidden' : 'visible'));
  Object.assign(state, { rpcs: [], requests: [], live: false, listener: null, request: () => Promise.resolve({ status: 'requested', ride_id: 'r2' }) });
  state.answers = { ride_dashboard: board(), ride_search_view: view(), ride_search_stop: 'cancelled' };
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('looking for a driver (plan CP-06)', () => {
  it('shows the time, the two points and the way to cancel from the start', async () => {
    state.answers.ride_search_view = view(35);
    await open();
    expect(screen.getByRole('heading', { name: t.titulo })).toBeInTheDocument();
    expect(screen.getByRole('timer')).toHaveTextContent('0:35');
    expect(screen.getByText('Rua A, 10')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.cancelar })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.deNovo })).not.toBeInTheDocument();
    expectAccessibleScreen();
    await pass(10_000);
    expect(screen.getByRole('timer')).toHaveTextContent('0:45');
  });

  it('without the channel, the acceptance shows within 5 seconds', async () => {
    await open();
    state.answers.ride_dashboard = board([leg('accepted', { driver_id: 'm' })]);
    await pass(5_000);
    expect(screen.getByRole('heading', { name: caminho.confirmado })).toBeInTheDocument();
  });

  it('with the channel, it shows on the change and not at the next reading', async () => {
    state.live = true;
    await open();
    await vi.dynamicImportSettled();
    await pass(300);
    const before = calls('ride_dashboard').length;
    await pass(6_000);
    expect(calls('ride_dashboard')).toHaveLength(before);
    state.answers.ride_dashboard = board([leg('accepted', { driver_id: 'm' })]);
    act(() => state.listener!.onChange());
    await pass(300);
    expect(screen.getByRole('heading', { name: caminho.confirmado })).toBeInTheDocument();
  });

  it('reads nothing and ends nothing while the tab is hidden', async () => {
    await open();
    hidden = true;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    const before = state.rpcs.length;
    await pass(200_000);
    expect(state.rpcs).toHaveLength(before);
    hidden = false;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await pass(0);
    expect(screen.getByRole('heading', { name: t.ninguem })).toBeInTheDocument();
  });

  it('cancels in two taps, once, and goes back to the price', async () => {
    await open();
    await tap(t.cancelar);
    expect(calls('ride_search_stop')).toHaveLength(0);
    const yes = screen.getByRole('button', { name: t.simCancelar });
    fireEvent.click(yes);
    fireEvent.click(yes);
    await pass(0);
    expect(calls('ride_search_stop')).toHaveLength(1);
    expect(screen.getByText(viagem.buscaCancelada)).toBeInTheDocument();
    expect(screen.getByText(preco.calculando)).toBeInTheDocument();
  });

  it('asks before cancelling, with the blue button and the focus on going on', async () => {
    await open();
    await tap(t.cancelar);
    const stay = screen.getByRole('button', { name: t.continuar });
    expect(stay).toHaveClass(...simpleButton.split(' '));
    expect(stay).toHaveFocus();
    expect(screen.getByRole('button', { name: t.simCancelar })).toHaveClass(...simpleSecondaryButton.split(' '));
    await tap(t.continuar);
    expect(calls('ride_search_stop')).toHaveLength(0);
    expect(screen.getByRole('heading', { name: t.titulo })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.cancelar })).toBeInTheDocument();
  });

  it('when a driver accepted just before, the cancel leaves the ride and the screen follows it', async () => {
    await open();
    await tap(t.cancelar);
    state.answers.ride_search_stop = 'accepted';
    state.answers.ride_dashboard = board([leg('accepted', { driver_id: 'm' })]);
    await tap(t.simCancelar);
    expect(screen.getByRole('heading', { name: caminho.confirmado })).toBeInTheDocument();
    expect(screen.queryByText(viagem.buscaCancelada)).not.toBeInTheDocument();
  });

  it('after 90 seconds offers the ways out, still looking', async () => {
    await open();
    await pass(89_000);
    expect(screen.queryByRole('button', { name: t.deNovo })).not.toBeInTheDocument();
    await pass(1_000);
    for (const name of [t.deNovo, t.cancelar]) expect(screen.getByRole('button', { name })).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/avise-me/i);
    expect(calls('ride_search_stop')).toHaveLength(0);
    expect(document.body).not.toHaveTextContent('plantão');
    expect(document.body).not.toHaveTextContent(/outro app|Uber|inDrive/i);
    expectAccessibleScreen();
  });

  it('ends by itself after 120 seconds and keeps the ways out', async () => {
    await open();
    await pass(120_000);
    expect(calls('ride_search_stop')).toHaveLength(1);
    expect(screen.getByRole('heading', { name: t.ninguem })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.deNovo })).toBeInTheDocument();
    await pass(60_000);
    expect(calls('ride_search_stop')).toHaveLength(1);
  });

  it('ends at once when the server says there is no driver', async () => {
    state.answers.ride_dashboard = board([leg('requested', { dispatch_state: 'no_driver' })]);
    await open();
    expect(screen.getByRole('heading', { name: t.ninguem })).toBeInTheDocument();
  });

  it('when the server ends the search first, keeps the ways out; an old search does not come back', async () => {
    const lapsed = board([leg('cancelled', { dispatch_state: 'no_driver' })]);
    await open();
    await pass(30_000);
    state.answers.ride_dashboard = lapsed;
    await pass(5_000);
    expect(screen.getByRole('heading', { name: t.ninguem })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.deNovo })).toBeInTheDocument();
    expect(calls('ride_search_stop')).toHaveLength(0);
    cleanup();
    await open();
    expect(screen.queryByRole('heading', { name: t.ninguem })).not.toBeInTheDocument();
  });

  it('if ending fails, says so and tries again with the same key', async () => {
    state.answers.ride_search_stop = new Error('network');
    await open();
    await pass(120_000);
    expect(screen.getByRole('alert')).toHaveTextContent(t.falhou);
    state.answers.ride_search_stop = 'cancelled';
    await pass(10_000);
    expect(screen.getByRole('heading', { name: t.ninguem })).toBeInTheDocument();
    const keys = calls('ride_search_stop').map(call => call.args?.p_key);
    expect(new Set(keys).size).toBe(1);
  });

  it('tries again with a new request of the same trip, after ending the first', async () => {
    await open();
    await pass(90_000);
    state.request = () => {
      expect(calls('ride_search_stop')).toHaveLength(1);
      state.answers.ride_dashboard = board([leg('requested', { id: 'l2' })]);
      return Promise.resolve({ status: 'requested', ride_id: 'r2' });
    };
    await tap(t.deNovo);
    await pass(0);
    expect(state.requests).toEqual([expect.objectContaining({
      option: 'comum', expected_cents: 2350, origin: { label: 'Rua A, 10', lat: -23.61, lng: -46.63 }, destination: { label: 'Rua B, 20', lat: -23.65, lng: -46.64 },
    })]);
    expect(screen.getByRole('heading', { name: t.titulo })).toBeInTheDocument();
    expect(calls('ride_search_view').at(-1)?.args).toEqual({ p_leg: 'l2' });
  });

  it('a lost answer keeps the key; a higher price is refused and goes to the price screen', async () => {
    await open();
    await pass(120_000);
    state.request = () => Promise.reject({ code: 'timeout', message: 'timeout' });
    await tap(t.deNovo);
    expect(screen.getByRole('alert')).toHaveTextContent(t.semResposta);
    state.request = () => Promise.resolve({ status: 'price_changed', quote_id: 'q', total_cents: 2600 });
    await tap(t.deNovo);
    expect(state.requests[1].key).toBe(state.requests[0].key);
    expect(calls('ride_consent')[0].args).toEqual({ p_quote: 'q', p_accept: false });
    expect(screen.getByText(preco.calculando)).toBeInTheDocument();
  });

});
