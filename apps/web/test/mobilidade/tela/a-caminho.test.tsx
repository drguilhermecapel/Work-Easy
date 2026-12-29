import { readFileSync } from 'node:fs';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { avisosCorrida } from '../../../copy/corrida/avisos';
import { ajuda } from '../../../copy/corrida/ajuda';
import { caminho as t } from '../../../copy/corrida/caminho';
import { viagem } from '../../../copy/corrida/tela';
import { cancelar } from '../../../copy/corrida/mudar';
import { fim } from '../../../copy/corrida/fim';
import { expectAccessibleScreen } from '../../a11y/contract';
import { openNetwork } from './network';

// Plan CP-07: who comes, in which car and the code to say, with nothing to tap.
type Rpc = { name: string; args?: Record<string, unknown> };
const state = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  rpcs: [] as unknown[],
  requests: [] as Record<string, unknown>[],
  request: (() => Promise.resolve({})) as () => Promise<unknown>,
  live: false,
  channel: null as null | { topic: string; onEvent: (event: unknown) => void; onLive: (live: boolean) => void },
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
    if (name !== 'ride-driver-file') return new Promise(() => undefined);
    state.requests.push(body);
    return state.request();
  },
}));
vi.mock('../../../platform/rideLive', () => ({
  loadRideLiveTransport: async () => ({
    open: (topic: string, handlers: { onEvent: (event: unknown) => void; onLive: (live: boolean) => void }) => {
      state.channel = { topic, ...handlers };
      handlers.onLive(true);
      return () => { state.channel = null; };
    },
  }),
}));
vi.mock('../../../components/mobility/RideCityMap', () => ({
  default: ({ label, vehicle, points }: { label: string; vehicle?: { lat: number } | null; points: { label?: string }[] }) =>
    <figure aria-label={label} data-car={vehicle?.lat} data-to={points[0].label} />,
}));
const { default: RideScreen } = await import('../../../pages/mobilidade/RideScreen');
// The page loads this step on demand: load it before the clock is faked
await import('../../../components/mobility/screen/RideArrivingStep');
await import('../../../components/mobility/screen/RideTripStep');

const driver = { name: 'Nome Fictício', number: 'TESTE-01', model: 'Sedã de Ensaio', plate: 'XXX0A00', photos: { driver_photo: 'f1', vehicle_photo: 'f2' } };
const trip = (extra: object = {}) => ({ status: 'accepted', eta: null, arrived_at: null, simulation: false, driver, ...extra });
const board = (leg: string, status = 'accepted') => ({
  enabled: true, quote_enabled: true, dispatch_enabled: true, simulation: false, areas: [], driver: null, quotes: [], reviews: [], offers: [],
  rides: [{ id: 'r1', passenger_id: 'eu', booking_id: null, scheduled_at: null, kind: 'instant', status,
    legs: [{ id: leg, seq: 1, status, driver_id: 'm', payer: 'passenger', can_cancel: true, origin: 'A', destination: 'B', fare_cents: 2350 }] }],
});
const calls = (name: string) => (state.rpcs as Rpc[]).filter(call => call.name === name);
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const tap = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await pass(0); };
// The code outlives the screen, so each test has a ride of its own
let leg = '';
let count = 0;
const open = async () => {
  const view = render(<MemoryRouter><RideScreen guest={false} offlineDemo={false} userId="eu" network={openNetwork} destination="" legacy={() => <p>Página completa</p>} /></MemoryRouter>);
  await act(async () => { await vi.dynamicImportSettled(); });
  await pass(0);
  return view;
};
let hidden = false;
let photo: () => Promise<Response>;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-22T15:00:00Z') });
  hidden = false;
  leg = 'l' + ++count;
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (hidden ? 'hidden' : 'visible'));
  vi.stubEnv('VITE_SUPABASE_URL', 'https://banco.invalid');
  photo = async () => ({ ok: true, blob: async () => new Blob(['foto']) }) as Response;
  vi.stubGlobal('fetch', vi.fn(() => photo()));
  Object.assign(URL, { createObjectURL: () => 'blob:foto', revokeObjectURL: () => undefined });
  Object.assign(state, { rpcs: [], requests: [], live: false, listener: null, request: () => Promise.resolve({ path: '/storage/v1/object/sign/ride-driver-files/x?token=y' }) });
  state.answers = {
    ride_dashboard: board(leg), ride_trip_view: trip(), ride_issue_pin: { pin: '012345', expires_at: '2026-12-22T15:10:00Z' },
    ride_search_view: { seconds: 60, option: 'comum', fare_cents: 2350, origin: { label: 'Rua A, 10', lat: -23.61, lng: -46.63 }, destination: { label: 'Rua B, 20', lat: -23.65, lng: -46.64 } },
    ride_communication: { role: 'passenger', status: 'accepted', shares: [], messages: [] },
    ride_passenger_updates: { external_available: false, forward: false, items: [] },
  };
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the driver on the way (plan CP-07)', () => {
  it('giving up asks once and goes back to the destination with the trip kept (plan CP-12)', async () => {
    state.answers.ride_transition = { status: 'cancelled' };
    await open();
    await act(async () => { await vi.dynamicImportSettled(); });
    await tap(cancelar.botao);
    expect(screen.getByRole('dialog')).toHaveTextContent(cancelar.regra);
    expect(calls('ride_transition')).toHaveLength(0);
    state.answers.ride_dashboard = { ...board(leg, 'cancelled') };
    await tap(cancelar.sim);
    await act(async () => { await vi.dynamicImportSettled(); });
    await pass(0);
    expect(calls('ride_transition')).toHaveLength(1);
    expect(screen.getByText('Rua B, 20')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: cancelar.botao })).not.toBeInTheDocument();
  });

  it('shows picture, name, car, plate and code without a tap', async () => {
    await open();
    expect(screen.getByRole('heading', { name: t.confirmado })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: t.foto(driver.name) })).toHaveAttribute('src', 'blob:foto');
    expect(screen.getByRole('img', { name: t.fotoCarro })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: driver.name })).toBeInTheDocument();
    expect(screen.getByText(driver.model)).toBeInTheDocument();
    expect(screen.getByText(driver.plate)).toHaveClass('journey-big');
    expect(screen.getByRole('group', { name: t.codigo })).toHaveTextContent('012 345');
    expect(screen.getByText('0 1 2 3 4 5')).toBeInTheDocument();
    // 28 px or more, whatever the general rule of the simple screen says
    expect(readFileSync('components/mobility/journey.css', 'utf8')).toMatch(/\.journey\.is-simple \.journey-big \{[^}]*font-size: 2rem/);
    expect(calls('ride_issue_pin')).toHaveLength(1);
    expect(screen.getByText('Rua A, 10')).toBeInTheDocument();
    expectAccessibleScreen();
  });

  it('a picture that fails leaves the initials and the rest of the card', async () => {
    photo = async () => new Response('', { status: 404 });
    await open();
    expect(screen.queryByRole('img', { name: t.foto(driver.name) })).not.toBeInTheDocument();
    expect(screen.getByText('NF')).toBeInTheDocument();
    expect(screen.getByText(driver.plate)).toBeInTheDocument();
  });

  it('asks for a new code only when the first runs out, and never from a hidden tab', async () => {
    await open();
    await pass(9 * 60_000);
    expect(calls('ride_issue_pin')).toHaveLength(1);
    hidden = true;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await pass(5 * 60_000);
    expect(calls('ride_issue_pin')).toHaveLength(1);
    state.answers.ride_issue_pin = { pin: '999888', expires_at: '2026-12-22T15:24:00Z' };
    hidden = false;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await pass(0);
    expect(calls('ride_issue_pin')).toHaveLength(2);
    expect(screen.getByRole('group', { name: t.codigo })).toHaveTextContent('999 888');
  });

  it('opening the screen again keeps the code already told', async () => {
    const view = await open();
    view.unmount();
    await open();
    expect(calls('ride_issue_pin')).toHaveLength(1);
    expect(screen.getByRole('group', { name: t.codigo })).toHaveTextContent('012 345');
  });

  it('respects the wait of the server and then shows the code', async () => {
    state.answers.ride_issue_pin = new Error('ride_pin_wait');
    await open();
    expect(screen.getByText(t.codigoEspera)).toBeInTheDocument();
    state.answers.ride_issue_pin = { pin: '012345', expires_at: '' };
    await pass(20_000);
    expect(calls('ride_issue_pin')).toHaveLength(1);
    await pass(1_000);
    expect(screen.getByRole('group', { name: t.codigo })).toHaveTextContent('012 345');
  });

  it('a refusal that waiting does not solve points to the help and is not repeated', async () => {
    state.answers.ride_issue_pin = new Error('ride_identity_verification_required');
    await open();
    expect(screen.getByText(t.codigoRecusado)).toBeInTheDocument();
    await pass(120_000);
    expect(calls('ride_issue_pin')).toHaveLength(1);
  });

  it('tells the minutes and the arrival within 5 seconds', async () => {
    state.answers.ride_trip_view = trip({ status: 'arriving', forecast: '2026-12-22T15:06:20Z' });
    await open();
    expect(screen.getByRole('heading', { level: 2, name: t.titulo })).toBeInTheDocument();
    expect(screen.getByText(t.chega(7))).toBeInTheDocument();
    state.answers.ride_trip_view = trip({ status: 'arriving', arrived_at: '2026-12-22T15:06:00Z' });
    await pass(5_000);
    expect(screen.getByRole('heading', { name: t.chegou })).toBeInTheDocument();
    expect(screen.getByText(t.vaAoEmbarque)).toBeInTheDocument();
  });

  it('at the pickup, says until when the driver waits, where the market has a rule (DM-13)', async () => {
    state.answers.ride_cancel_preview = { now: new Date().toISOString(), fee_cents: 0, later_cents: 0, free_until: null, no_show_at: '2026-12-22T15:11:00Z', no_show_cents: 0 };
    state.answers.ride_trip_view = trip({ status: 'arriving', arrived_at: '2026-12-22T15:06:00Z' });
    await open();
    expect(screen.getByText(t.esperaAte('12:11'))).toBeInTheDocument();
  });

  it('with the channel of the ride, shows the arrival without waiting for the next read (DM-06)', async () => {
    state.answers.ride_trip_view = trip({ status: 'arriving', topic: 'ride:x:aa' });
    const view = await open();
    expect(state.channel?.topic).toBe('ride:x:aa');
    const before = calls('ride_trip_view').length;
    await pass(15_000);
    expect(calls('ride_trip_view')).toHaveLength(before);
    state.answers.ride_trip_view = trip({ status: 'arriving', topic: 'ride:x:aa', arrived_at: '2026-12-22T15:06:00Z' });
    await act(async () => { state.channel?.onEvent({ kind: 'state', status: 'arriving' }); });
    expect(screen.getByRole('heading', { name: t.chegou })).toBeInTheDocument();
    act(() => { state.channel?.onLive(false); });
    await pass(5_000);
    expect(calls('ride_trip_view').length).toBeGreaterThan(before + 1);
    view.unmount();
    expect(state.channel).toBeNull();
  });

  it('says when the ride was cancelled, and lets the person ask again', async () => {
    await open();
    state.answers.ride_trip_view = trip({ status: 'cancelled', driver: null });
    state.answers.ride_dashboard = board(leg, 'cancelled');
    await pass(5_000);
    expect(screen.getByText(viagem.cancelada)).toBeInTheDocument();
  });

  it('getting in goes on to the trip', async () => {
    await open();
    state.answers.ride_trip_view = trip({ status: 'boarded' });
    state.answers.ride_dashboard = board(leg, 'boarded');
    await pass(5_000);
    expect(screen.getByRole('heading', { level: 2, name: t.emViagem })).toBeInTheDocument();
    expect(screen.queryByText('Página completa')).not.toBeInTheDocument();
  });

  it('without the data of the driver warns, and says when it is a rehearsal', async () => {
    state.answers.ride_trip_view = trip({ driver: null });
    const view = await open();
    expect(screen.getByText(t.semDados)).toBeInTheDocument();
    view.unmount();
    state.answers.ride_trip_view = trip({ driver: null, simulation: true });
    await open();
    expect(screen.getByText(t.ensaio)).toBeInTheDocument();
  });

  it('shows the last message of the driver and sends one, with the same key after a failure', async () => {
    state.answers.ride_communication = { role: 'passenger', status: 'accepted', shares: [], messages: [{ id: 'm1', mine: false, text: 'Estou na esquina', at: '' }] };
    state.answers.ride_chat_send = new Error('network');
    await open();
    expect(screen.getByText('Estou na esquina')).toBeInTheDocument();
    await tap(t.mensagem);
    fireEvent.change(screen.getByLabelText(t.escreva), { target: { value: 'Já desço' } });
    await tap(t.enviar);
    expect(screen.getByRole('alert')).toHaveTextContent(t.mensagemFalhou);
    state.answers.ride_chat_send = 'm2';
    await tap(t.enviar);
    const sent = calls('ride_chat_send').map(call => call.args);
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
    expect(sent[0]).toMatchObject({ p_leg: leg, p_text: 'Já desço' });
    expect(screen.getByLabelText(t.escreva)).toHaveValue('');
  });

  it('offers notices only with the channel open, and turns them on with a tap', async () => {
    const view = await open();
    expect(screen.queryByRole('button', { name: avisosCorrida.ligar })).not.toBeInTheDocument();
    view.unmount();
    state.answers.ride_passenger_updates = { external_available: true, forward: false, items: [] };
    await open();
    state.answers.ride_passenger_updates = { external_available: true, forward: true, items: [] };
    await tap(avisosCorrida.ligar);
    expect(calls('ride_passenger_updates').at(-1)?.args).toEqual({ p_forward: true });
    expect(screen.getByText(avisosCorrida.ligado)).toBeInTheDocument();
  });

  it('asks the team for help without leaving the ride (O35)', async () => {
    state.answers.ride_support_contact = { environment: 'live', channel: 'phone', address: '+551100000000', team: null, from: null, until: null, on_duty: false, requests: [] };
    state.answers.ride_open_help = 'ABC-123';
    await open();
    await tap(ajuda.botao);
    await act(async () => { await vi.dynamicImportSettled(); });
    await pass(0);
    expect(screen.getByRole('heading', { name: t.confirmado })).toBeInTheDocument();
    expect(screen.getByText(ajuda.semPlantao)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+551100000000' })).toHaveAttribute('href', 'tel:+551100000000');
    await tap(ajuda.pedir);
    expect(screen.getByText(ajuda.escolha)).toBeInTheDocument();
    expect(calls('ride_open_help')).toHaveLength(0);
    fireEvent.click(screen.getByRole('radio', { name: ajuda.motivos.no_show }));
    await tap(ajuda.pedir);
    expect(calls('ride_open_help')[0].args).toEqual({ p_leg: leg, p_reason: 'no_show' });
    expect(screen.getByText(ajuda.pedido('ABC-123'))).toBeInTheDocument();
    expectAccessibleScreen();
    await tap(ajuda.esconder);
    expect(screen.queryByRole('region', { name: ajuda.titulo })).not.toBeInTheDocument();
  });
});

// Plan CP-08: the car on the map from the accept to the destination, and what the card says about both.
describe('the car on the map (plan CP-08)', () => {
  const at = (second: number) => new Date(Date.UTC(2026, 11, 22, 15, 0, second)).toISOString();
  const moving = (lat: number, second: number, extra: object = {}) => trip({ status: 'arriving', topic: 'ride:x:aa', now: at(second), forecast: at(second + 240), position: { lat, lng: -46.63, at: at(second), heading: 90 }, ...extra });
  const map = (name: string) => screen.getByRole('figure', { name });

  it('one tap opens the map, and the car moves with each message of the channel', async () => {
    state.answers.ride_trip_view = moving(-23.62, 0);
    await open();
    expect(screen.getByText(t.chega(4))).toBeInTheDocument();
    await tap(t.verCarro);
    await act(async () => { await vi.dynamicImportSettled(); });
    expect(map(t.mapaComCarro)).toHaveAttribute('data-car', '-23.62');
    expect(map(t.mapaComCarro)).toHaveAttribute('data-to', 'Rua A, 10');
    await act(async () => { state.channel?.onEvent({ kind: 'position', status: 'arriving', eta: null, forecast: at(65), position: { lat: -23.615, lng: -46.63, at: at(4) } }); });
    expect(map(t.mapaComCarro)).toHaveAttribute('data-car', '-23.615');
    expect(screen.getByText(t.chega(2))).toBeInTheDocument();
    expectAccessibleScreen();
  });

  it('the minutes follow the clock of the server when the one of the device is wrong', async () => {
    state.answers.ride_trip_view = moving(-23.62, 600);
    await open();
    expect(screen.getByText(t.chega(4))).toBeInTheDocument();
  });

  it('says how old the position is, and a lost network takes it away but keeps the plate', async () => {
    state.answers.ride_trip_view = moving(-23.62, 0);
    await open();
    await tap(t.verCarro);
    await act(async () => { await vi.dynamicImportSettled(); });
    expect(screen.queryByText(/O carro estava aqui/)).not.toBeInTheDocument();
    act(() => { state.channel?.onLive(false); });
    state.answers.ride_trip_view = new Error('offline');
    await pass(40_000);
    expect(screen.getByText(t.posicaoAntiga(40))).toBeInTheDocument();
    await pass(90_000);
    expect(map(t.mapa)).not.toHaveAttribute('data-car');
    expect(screen.getByRole('alert')).toHaveTextContent(t.semLeitura);
    expect(screen.getByText(driver.plate)).toBeInTheDocument();
  });

  it('does not read from a hidden tab, and reads at once when it comes back', async () => {
    await open();
    hidden = true;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await pass(0);
    const before = calls('ride_trip_view').length;
    await pass(60_000);
    expect(calls('ride_trip_view')).toHaveLength(before);
    hidden = false;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await pass(0);
    expect(calls('ride_trip_view')).toHaveLength(before + 1);
  });

  it('without a position the card and the text stand on their own', async () => {
    await open();
    expect(screen.getByRole('button', { name: t.verMapa })).toBeInTheDocument();
    expect(screen.getByText(t.avisa)).toBeInTheDocument();
    expect(screen.getByText(t.novo)).toBeInTheDocument();
  });

  it('the card tells the colour and the average, and ignores a colour it does not know', async () => {
    state.answers.ride_trip_view = trip({ driver: { ...driver, color: 'silver', rating: 4.8 } });
    const view = await open();
    expect(screen.getByText('Prata')).toBeInTheDocument();
    expect(screen.getByText(t.nota('4,8'))).toBeInTheDocument();
    view.unmount();
    state.answers.ride_trip_view = trip({ driver: { ...driver, color: 'x', rating: 5 } });
    await open();
    expect(screen.getByText(driver.model)).toBeInTheDocument();
    expect(screen.getByText(t.nota('5,0'))).toBeInTheDocument();
  });

  it('on the trip the map stays open, now to the destination, and the end shows the summary of the trip', async () => {
    state.answers.ride_trip_view = moving(-23.62, 0);
    await open();
    await tap(t.verCarro);
    await act(async () => { await vi.dynamicImportSettled(); });
    state.answers.ride_trip_view = moving(-23.63, 5, { status: 'boarded' });
    state.answers.ride_dashboard = board(leg, 'boarded');
    await act(async () => { state.channel?.onEvent({ kind: 'state', status: 'boarded' }); });
    await pass(0);
    expect(map(t.mapaComCarro)).toHaveAttribute('data-to', 'Rua B, 20');
    expect(screen.getByText(t.chegaAoDestino(4))).toBeInTheDocument();
    expect(screen.queryByText(t.confira)).not.toBeInTheDocument();
    expect(screen.queryByRole('group', { name: t.codigo })).not.toBeInTheDocument();
    expectAccessibleScreen();
    expect(screen.getByRole('button', { name: ajuda.botao })).toBeInTheDocument();

    state.answers.ride_trip_view = trip({ status: 'completed', driver: null });
    state.answers.ride_dashboard = board(leg, 'completed');
    await pass(20_000);
    await act(async () => { await vi.dynamicImportSettled(); });
    await pass(0);
    expect(screen.getByRole('heading', { name: fim.titulo })).toBeInTheDocument();
    await tap(fim.outra);
    expect(screen.queryByRole('heading', { name: fim.titulo })).not.toBeInTheDocument();
  });
});
