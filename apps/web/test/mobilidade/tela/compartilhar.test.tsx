import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { acompanhar } from '../../../copy/corrida/acompanhar';
import { compartilhar as t, emergencia } from '../../../copy/corrida/compartilhar';
import { expectAccessibleScreen } from '../../a11y/contract';

// Plan CP-09: the trip shown by a link, and the emergency button.
type Rpc = { name: string; args?: Record<string, unknown> };
const state = vi.hoisted(() => ({ answers: {} as Record<string, unknown>, rpcs: [] as unknown[], share: vi.fn(), auth: { loading: false, isAuthenticated: false, authUser: null }, noPanel: false }));
vi.mock('../../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => state.auth }));
vi.mock('../../../platform/share', () => ({ sharePayload: state.share }));
vi.mock('../../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../services/client')>()),
  db: () => ({
    rpc: async (name: string, args?: Record<string, unknown>) => {
      state.rpcs.push({ name, args });
      const answer = state.answers[name] ?? null;
      return answer instanceof Error ? { data: null, error: { message: answer.message } } : { data: answer, error: null };
    },
  }),
}));
vi.mock('../../../components/mobility/RideCityMap', () => ({
  default: ({ label, points, zoom }: { label: string; points: { lat: number; lng: number }[]; zoom?: number }) =>
    <figure aria-label={label} data-at={`${points[0].lat},${points[0].lng}`} data-zoom={zoom} />,
}));
vi.mock('../../../components/mobility/safety/RideSafety', () => {
  if (state.noPanel) throw new TypeError('Failed to fetch dynamically imported module');
  return { SafetyPanel: ({ leg }: { leg: string }) => <p>Painel de {leg}</p> };
});
const { default: RideShareButton } = await import('../../../components/mobility/screen/RideShareButton');
const { default: RideArrivingStep } = await import('../../../components/mobility/screen/RideArrivingStep');
const { default: RideTripStep } = await import('../../../components/mobility/screen/RideTripStep');
const { default: Convite } = await import('../../../pages/mobilidade/Convite');
await import('../../../components/mobility/screen/RidePublicTrip');

const TOKEN = 'a1'.repeat(32);
const UNTIL = '2026-12-22T16:00:00.000Z';
const calls = (name: string) => (state.rpcs as Rpc[]).filter(call => call.name === name);
const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const settle = async () => { await act(async () => { await vi.dynamicImportSettled(); }); await pass(0); };
const tap = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };
const button = (share = { open: true, until: null as string | null }) => {
  const at = (now: typeof share) => <MemoryRouter><RideShareButton leg="l1" share={now} skew={0} /></MemoryRouter>;
  const view = render(at(share));
  return { ...view, answer: (now: typeof share) => view.rerender(at(now)) };
};
const seen = (extra: object = {}) => ({
  status: 'boarded', simulation: false, now: '2026-12-22T15:00:00Z', expires_at: UNTIL, forecast: '2026-12-22T15:07:00Z',
  position: { lat: -23.59, lng: -46.63, at: '2026-12-22T14:59:50Z' }, driver: { name: 'Nome', model: 'Sedã de Ensaio', plate: 'XXX0A00', color: 'silver' }, ...extra,
});
const follow = async (hash = '#acompanhar=' + TOKEN) => {
  const view = render(<MemoryRouter initialEntries={['/corridas/convite' + hash]}><Convite /></MemoryRouter>);
  await settle();
  return view;
};
let hidden = false;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-22T15:00:00Z') });
  hidden = false;
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (hidden ? 'hidden' : 'visible'));
  state.rpcs = [];
  state.share.mockReset().mockResolvedValue('shared');
  state.answers = { ride_share_link: { token: TOKEN, expires_at: UNTIL }, ride_share_link_stop: true, ride_public_progress: seen() };
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('sharing the trip (plan CP-09)', () => {
  it('one tap makes the link and opens the sheet of the device, with the secret only in the fragment', async () => {
    button();
    expect(screen.getByText(t.explica)).toBeInTheDocument();
    await tap(t.botao);
    expect(calls('ride_share_link')).toEqual([{ name: 'ride_share_link', args: { p_leg: 'l1' } }]);
    const { url, text } = state.share.mock.calls[0][0] as { url: string; text: string };
    const link = new URL(url);
    expect([link.pathname, link.search, link.hash]).toEqual(['/corridas/convite', '', '#acompanhar=' + TOKEN]);
    expect(text).not.toContain(TOKEN);
    expect(screen.getByText(t.enviado)).toBeInTheDocument();
    expect(screen.getByText(t.ate('13:00'))).toBeInTheDocument();
    expectAccessibleScreen();
  });

  it('sending again uses the same link, until it is about to end', async () => {
    button();
    await tap(t.botao);
    await tap(t.denovo);
    expect(calls('ride_share_link')).toHaveLength(1);
    expect(state.share).toHaveBeenCalledTimes(2);
    await pass(56 * 60_000);
    await tap(t.denovo);
    expect(calls('ride_share_link')).toHaveLength(2);
  });

  it('two quick taps make one link', async () => {
    button();
    const share = screen.getByRole('button', { name: t.botao });
    fireEvent.click(share);
    fireEvent.click(share);
    await settle();
    expect(calls('ride_share_link')).toHaveLength(1);
  });

  it.each([['copied', t.copiado], ['cancelled', t.cancelado], ['unavailable', t.copie]])('says what to do when the device answers %s', async (outcome, text) => {
    state.share.mockResolvedValue(outcome);
    button();
    await tap(t.botao);
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(!!screen.queryByText(new RegExp('#acompanhar=' + TOKEN))).toBe(outcome === 'unavailable');
  });

  it('a link made before the screen was opened can be stopped, and stays stopped', async () => {
    const view = button({ open: true, until: UNTIL });
    await tap(t.parar);
    expect(calls('ride_share_link_stop')).toHaveLength(1);
    expect(screen.getByText(t.parou)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.parar })).not.toBeInTheDocument();
    // An answer that was already on its way still brings the old one
    view.answer({ open: true, until: UNTIL });
    expect(screen.queryByRole('button', { name: t.parar })).not.toBeInTheDocument();
    view.answer({ open: true, until: '2026-12-22T16:10:00Z' });
    expect(screen.getByRole('button', { name: t.parar })).toBeInTheDocument();
  });

  it('a stop that failed says so and keeps the button', async () => {
    state.answers.ride_share_link_stop = new Error('not_allowed');
    button({ open: true, until: UNTIL });
    await tap(t.parar);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.parar })).toBeInTheDocument();
  });

  it('with the switch off nothing is offered, and a link already sent can still be stopped', () => {
    const view = button({ open: false, until: null });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    view.answer({ open: false, until: UNTIL });
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.getByRole('button', { name: t.parar })).toBeInTheDocument();
  });
});

describe('the trip for whoever has the link (plan CP-09)', () => {
  it('opens without an account and shows the driver, the car and the region', async () => {
    await follow();
    expect(calls('ride_public_progress')[0].args).toEqual({ p_token: TOKEN });
    expect(screen.getByRole('heading', { name: 'Nome' })).toBeInTheDocument();
    expect(screen.getByText('XXX0A00')).toBeInTheDocument();
    expect(screen.getByText('Prata')).toBeInTheDocument();
    expect(screen.getByText(acompanhar.chega(7))).toBeInTheDocument();
    await tap(acompanhar.verRegiao);
    const map = screen.getByRole('figure', { name: acompanhar.regiao });
    expect([map.dataset.at, map.dataset.zoom]).toEqual(['-23.59,-46.63', '13']);
    expectAccessibleScreen();
  });

  it('reads again every 10 seconds, never from a hidden tab', async () => {
    await follow();
    await pass(10_000);
    expect(calls('ride_public_progress')).toHaveLength(2);
    hidden = true;
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await pass(60_000);
    expect(calls('ride_public_progress')).toHaveLength(2);
  });

  it('at the end of the trip or of the link nothing of the trip stays, and it stops asking', async () => {
    await follow();
    state.answers.ride_public_progress = null;
    await pass(10_000);
    expect(screen.getByRole('heading', { name: acompanhar.fim })).toBeInTheDocument();
    expect(screen.queryByText('XXX0A00')).not.toBeInTheDocument();
    await pass(60_000);
    expect(calls('ride_public_progress')).toHaveLength(2);
  });

  it('without the network keeps what it knew for 2 minutes and goes on trying', async () => {
    await follow();
    state.answers.ride_public_progress = new Error('network');
    await pass(10_000);
    expect(screen.getByText(acompanhar.semLeitura)).toBeInTheDocument();
    expect(screen.getByText('XXX0A00')).toBeInTheDocument();
    await pass(120_000);
    expect(screen.queryByText('XXX0A00')).not.toBeInTheDocument();
    state.answers.ride_public_progress = seen({ position: null, forecast: null });
    await pass(10_000);
    expect(screen.getByText(acompanhar.semPosicao)).toBeInTheDocument();
    expect(screen.getByText(acompanhar.emViagem)).toBeInTheDocument();
  });

  it('a malformed link asks the base nothing, and the invites by account still ask who is there', async () => {
    await follow('#acompanhar=' + TOKEN.toUpperCase());
    expect(calls('ride_public_progress')).toHaveLength(0);
    expect(screen.getByRole('heading', { name: 'Convite de corridas' })).toBeInTheDocument();
  });
});

describe('the emergency button (plan CP-09)', () => {
  const map = { open: false, onOpen: () => undefined };
  const flags = { autosearch: false, reverse: false, guest: false };
  const steps = { accepted: RideArrivingStep, boarded: RideTripStep };
  // First of the group: once the panel has arrived, it stays
  it('keeps the call when the file of the panel does not arrive', async () => {
    state.noPanel = true;
    state.answers.ride_trip_view = { status: 'boarded', eta: null, arrived_at: null, simulation: false, driver: null, position: null };
    render(<MemoryRouter><RideTripStep leg="l9" map={map} addressFlags={flags} onChanged={() => undefined} /></MemoryRouter>);
    await settle();
    await tap(emergencia.botao);
    expect(screen.getByRole('link', { name: emergencia.ligar('190') })).toHaveAttribute('href', 'tel:190');
    expect(screen.queryByText('Painel de l9')).not.toBeInTheDocument();
    state.noPanel = false;
  });

  it.each(['accepted', 'boarded'] as const)('is there while the ride is %s: one tap shows the call and the panel', async status => {
    state.answers.ride_trip_view = { status, eta: null, arrived_at: null, simulation: false, driver: null, position: null };
    const Step = steps[status];
    render(<MemoryRouter><Step leg="l9" map={map} addressFlags={flags} canCancel onCancelled={() => undefined} onChanged={() => undefined} /></MemoryRouter>);
    await settle();
    await tap(emergencia.botao);
    expect(screen.getByRole('link', { name: emergencia.ligar('190') })).toHaveAttribute('href', 'tel:190');
    expect(screen.getByText('Painel de l9')).toBeInTheDocument();
  });

  it('offers the call while the ride was not read yet (O35)', async () => {
    state.answers.ride_trip_view = new Error('network');
    render(<MemoryRouter><RideTripStep leg="l9" map={map} addressFlags={flags} onChanged={() => undefined} /></MemoryRouter>);
    await settle();
    await tap(emergencia.botao);
    expect(screen.getByRole('link', { name: emergencia.ligar('190') })).toHaveAttribute('href', 'tel:190');
    expect(screen.queryByText(emergencia.ensaio)).not.toBeInTheDocument();
  });

  it('a test ride never offers the call', async () => {
    state.answers.ride_trip_view = { status: 'boarded', eta: null, arrived_at: null, simulation: true, driver: null, position: null };
    render(<MemoryRouter><RideTripStep leg="l9" map={map} addressFlags={flags} onChanged={() => undefined} /></MemoryRouter>);
    await settle();
    await tap(emergencia.botao);
    expect(screen.getByText(emergencia.ensaio)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: emergencia.ligar('190') })).not.toBeInTheDocument();
  });
});
