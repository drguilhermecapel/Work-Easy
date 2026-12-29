import { readFileSync } from 'node:fs';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { avisoCorrida, embarque as t, novoPreco, preco as p } from '../../../copy/corrida/tela';
import { busca } from '../../../copy/endereco/busca';
import { holdRideDraft } from '../../../lib/rideDraft';
import { expectAccessibleScreen } from '../../a11y/contract';

// Plan CP-05: from the destination to the request in three taps, with the server's price and never two rides.
type Call = { name: string; body: Record<string, unknown>; signal?: AbortSignal; answer: (data: unknown) => void; refuse: (code: string) => void };
const state = vi.hoisted(() => ({
  auth: { mode: 'backend', loading: false, isAuthenticated: true, authUser: { id: 'eu' } as { id: string } | null },
  answers: {} as Record<string, unknown>,
  rpcs: [] as string[],
  calls: [] as unknown[],
  consents: [] as Record<string, unknown>[],
  near: null as { label: string; district: string } | null,
}));
/** The table of consents, with the filters the service uses. */
const consents = vi.hoisted(() => () => {
  let rows = state.consents;
  const query = {
    select: () => query, order: () => query, limit: () => query,
    eq: (column: string, value: unknown) => { rows = rows.filter(row => row[column] === value); return query; },
    maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
  };
  return query;
});
vi.mock('../../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => state.auth }));
vi.mock('../../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () => Promise.resolve({ ...original.DEFAULT_SETTINGS, uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, corrida: 'opt_in' } }),
  };
});
vi.mock('../../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../services/client')>()),
  db: () => ({ from: () => consents(), rpc: async (name: string, args?: unknown) => { state.rpcs.push(name); if (name === 'ride_consent') { state.answers.declined = args; if (state.answers.lost) return { data: null, error: { message: String(state.answers.lost) } }; } return { data: state.answers[name] ?? [], error: null }; } }),
  invokeFunction: (name: string, body: Record<string, unknown>, _timeout?: number, signal?: AbortSignal) =>
    new Promise((resolve, reject) => {
      state.calls.push({ name, body, signal, answer: resolve, refuse: (code: string) => reject({ code, message: code }) });
    }),
}));
vi.mock('../../../lib/rideStreetIndex', () => ({
  searchLocalStreets: async () => [{ label: 'Rua B, 20', context: 'Centro', lat: -23.65, lng: -46.64 }],
  nearestStreet: async () => state.near,
}));
vi.mock('../../../services/bookings', () => ({ getBooking: async () => null, listMyBookings: async () => [] }));
vi.mock('../../../components/mobility/RideCityMap', () => ({
  default: ({ route = [] }: { route?: [number, number][] }) => <figure aria-label="Mapa da viagem" data-line={route.length} />,
}));
vi.mock('../../../pages/mobilidade/RideRequestFlow', () => ({
  default: ({ initialPoints }: { initialPoints?: { origin: { label: string }; destination: { label: string } } }) =>
    <p>Pedido de {initialPoints?.origin.label} a {initialPoints?.destination.label}</p>,
}));
const { default: Corridas } = await import('../../../pages/mobilidade/Corridas');

const network = {
  enabled: true, quote_enabled: true, dispatch_enabled: true, simulation: false, areas: [], extra_options: [],
  driver: null, rides: [], quotes: [], reviews: [], offers: [],
};
const origin = { label: 'Rua A, 10', context: 'Centro', lat: -23.61, lng: -46.63 };
const destination = { label: 'Rua B, 20', context: 'Centro', lat: -23.65, lng: -46.64 };
const option = (extra: object = {}) => ({ code: 'comum', label: 'Comum', fare_cents: 2350, available: true, approach_minutes: 5, duration_minutes: 12, ...extra });
const estimate = (options: object[] = [option()]) => ({
  network: true, market: 'sao-paulo', currency: 'BRL', options,
  route: { meters: 2000, minutes: 12, geometry: { type: 'LineString', coordinates: [[-46.63, -23.61], [-46.635, -23.63], [-46.64, -23.65]] } },
});
const estimates = () => (state.calls as Call[]).filter(call => call.name === 'ride-estimate');
const requests = () => (state.calls as Call[]).filter(call => call.name === 'ride-request');
const Where = () => {
  const navigate = useNavigate();
  return <><output data-testid="onde">{useLocation().pathname + useLocation().search}</output>
    <button type="button" onClick={() => navigate(-1)}>Voltar do celular</button><button type="button" onClick={() => navigate('/entrar')}>Sair daqui</button></>;
};
const phoneBack = () => tap('Voltar do celular');
const open = (points = true) => render(
  <MemoryRouter initialIndex={1} initialEntries={['/antes', points ? holdRideDraft({ origin, destination, text: { origin: '', destination: '' }, active: 'destination', instruction: '' }) : '/corridas']}>
    <Where />
    <Routes><Route path="/corridas" element={<Corridas />} /><Route path="/entrar" element={<p>Entrar</p>} /><Route path="/antes" element={<p>Outra página</p>} /></Routes>
  </MemoryRouter>,
);
const settle = async (call: Call, data: unknown) => act(async () => call.answer(data));
const refuse = async (call: Call, code: string) => act(async () => call.refuse(code));
const tap = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const accepted = { purpose: 'ride_notice', user_id: 'eu', version: avisoCorrida.versao, granted: true };
/** Points chosen, price shown, option tapped: the pickup step. */
const toPickup = async () => {
  open();
  await waitFor(() => expect(estimates()).toHaveLength(1));
  await settle(estimates()[0], estimate());
  await tap(p.continuar);
  await screen.findByRole('heading', { name: t.titulo });
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('we-ui-2', 'nova');
  localStorage.setItem('we-ui-journeys-2', JSON.stringify({ corrida: 'opt_in' }));
  state.answers = { ride_network_open: true, ride_dashboard: network, ride_passenger_updates: { external_available: false, forward: false, items: [] }, ride_my_places: [] };
  state.rpcs = [];
  state.calls = [];
  state.consents = [accepted];
  state.near = null;
});

describe('request in one tap (plan CP-05)', () => {
  it('takes three taps from the destination to the request, with the position already allowed', async () => {
    const position = vi.fn((ok: (at: unknown) => void) => ok({ coords: { latitude: origin.lat, longitude: origin.lng } }));
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { geolocation: { getCurrentPosition: position }, permissions: { query: async () => ({ state: 'granted' }) } }));
    try {
      open(false);
      await screen.findByText('Minha posição');
      const field = screen.getByRole('combobox', { name: 'Destino' });
      await userEvent.type(field, 'rua b');
      let taps = 0;
      const press = async (target: HTMLElement) => { taps++; await userEvent.click(target); };
      await press(await screen.findByRole('option', { name: /Rua B, 20/ }));
      await waitFor(() => expect(estimates()).toHaveLength(1));
      await settle(estimates()[0], estimate());
      await press(screen.getByRole('button', { name: p.continuar }));
      await press(await screen.findByRole('button', { name: t.confirmar }));
      expect(taps).toBe(3);
      expect(requests()).toHaveLength(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // "Modo simplificado" was a second name for "Letras e botões maiores", of Minha conta
  it('leaves the size of the letters to one place, under a single name', async () => {
    open(false);
    await screen.findByRole('combobox', { name: 'Destino' });
    expect(screen.queryByRole('button', { name: /Modo simplificado/ })).not.toBeInTheDocument();
  });

  it('never opens the permission question by itself', async () => {
    const position = vi.fn();
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { geolocation: { getCurrentPosition: position }, permissions: { query: async () => ({ state: 'prompt' }) } }));
    try {
      open(false);
      await screen.findByRole('heading', { name: 'Para onde?' });
      await act(async () => undefined);
      expect(position).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('shows where the driver comes, the price and the payment, and sends one call with the price as the ceiling', async () => {
    await toPickup();
    expect(screen.getByText('Rua A, 10 — Centro')).toBeInTheDocument();
    expect(screen.getByText(/R\$\s23,50/)).toBeInTheDocument();
    expect(screen.getByText(t.pix)).toBeInTheDocument();
    expect(screen.queryByText(avisoCorrida.titulo)).not.toBeInTheDocument();
    expectAccessibleScreen();
    await userEvent.dblClick(screen.getByRole('button', { name: t.confirmar }));
    expect(requests()).toHaveLength(1);
    expect(requests()[0].body).toEqual({
      key: expect.stringMatching(/^[0-9a-f-]{36}$/), option: 'comum', expected_cents: 2350, notice: null,
      origin: { lat: -23.61, lng: -46.63, label: 'Rua A, 10' }, destination: { lat: -23.65, lng: -46.64, label: 'Rua B, 20' },
    });
    const reads = state.rpcs.filter(name => name === 'ride_dashboard').length;
    await settle(requests()[0], { status: 'requested', ride_id: 'r' });
    expect(screen.getByText(t.procurando)).toBeInTheDocument();
    await waitFor(() => expect(state.rpcs.filter(name => name === 'ride_dashboard').length).toBeGreaterThan(reads));
  });

  it('on the first ride shows the notice and the button says that the tap agrees', async () => {
    state.consents = [{ ...accepted, version: '2020-01' }];
    await toPickup();
    expect(screen.getByRole('region', { name: avisoCorrida.titulo })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.confirmar })).not.toBeInTheDocument();
    await tap(t.concordar);
    expect(requests()[0].body.notice).toBe(avisoCorrida.versao);
  });

  it('a higher price is shown and needs a new tap, with the same key', async () => {
    await toPickup();
    await tap(t.confirmar);
    await settle(requests()[0], { status: 'price_changed', quote_id: 'q', total_cents: 2600 });
    expect(screen.getByRole('alert')).toHaveTextContent(/R\$\s23,50 para R\$\s26,00/);
    expect(requests()).toHaveLength(1);
    await tap(/Pedir por R\$\s26,00/);
    expect(requests()[1].body).toMatchObject({ key: requests()[0].body.key, expected_cents: 2600 });
  });

  it('going back from a higher price refuses it', async () => {
    await toPickup();
    await tap(t.confirmar);
    await settle(requests()[0], { status: 'price_changed', quote_id: 'q', total_cents: 2600 });
    await tap(t.voltar);
    expect(state.answers.declined).toEqual({ p_quote: 'q', p_accept: false });
    expect(screen.getByRole('heading', { name: 'Confira os pontos' })).toBeInTheDocument();
  });

  it('after a lost answer the new tap repeats the key; after a refusal it is a new request', async () => {
    await toPickup();
    await tap(t.confirmar);
    await refuse(requests()[0], 'timeout');
    expect(screen.getByRole('alert')).toHaveTextContent(t.semResposta);
    await tap(t.confirmar);
    expect(requests()[1].body.key).toBe(requests()[0].body.key);
    await refuse(requests()[1], 'quote_unavailable');
    expect(screen.getByRole('alert')).toHaveTextContent(t.venceu);
    await tap(t.verPreco);
    await waitFor(() => expect(estimates()).toHaveLength(2));
    await settle(estimates()[1], estimate());
    await tap(t.confirmar);
    expect(requests()[2].body.key).not.toBe(requests()[0].body.key);
  });

  it('says there is a ride already, and that the notice is missing', async () => {
    await toPickup();
    await tap(t.confirmar);
    await refuse(requests()[0], 'ride_notice_required');
    expect(screen.getByRole('region', { name: avisoCorrida.titulo })).toBeInTheDocument();
    await tap(t.concordar);
    expect(requests()[1].body.notice).toBe(avisoCorrida.versao);
    await refuse(requests()[1], 'ride_already_requested');
    expect(screen.getByRole('alert')).toHaveTextContent(t.jaTemCorrida);
    expect(screen.getByRole('button', { name: t.verCorrida })).toBeInTheDocument();
  });

  it('says that the Pix of the last ride is still open, and takes the person to it (CP-10)', async () => {
    await toPickup();
    await tap(t.confirmar);
    await refuse(requests()[0], 'ride_payment_pending');
    expect(screen.getByRole('alert')).toHaveTextContent(t.pixAberto);
    expect(screen.getByRole('button', { name: t.verPix })).toBeInTheDocument();
  });

  it('when somebody else has to agree, opens the full request with the points', async () => {
    await toPickup();
    await tap(t.confirmar);
    await settle(requests()[0], { status: 'other_screen' });
    expect(await screen.findByText('Pedido de Rua A, 10 a Rua B, 20')).toBeInTheDocument();
  });

  it('tells the driver a place, never "Minha posição"', async () => {
    const position = vi.fn((ok: (at: unknown) => void) => ok({ coords: { latitude: origin.lat, longitude: origin.lng } }));
    vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { geolocation: { getCurrentPosition: position }, permissions: { query: async () => ({ state: 'granted' }) } }));
    try {
      for (const [near, sent] of [[{ label: 'Rua C', district: 'Centro' }, busca.pertoDe('Rua C')], [null, busca.pontoMarcado]] as const) {
        state.near = near;
        state.calls = [];
        const view = open(false);
        await screen.findByText(new RegExp(near ? busca.pertoDe('Rua C') : busca.minhaPosicao));
        await userEvent.type(screen.getByRole('combobox', { name: 'Destino' }), 'rua b');
        await userEvent.click(await screen.findByRole('option', { name: /Rua B, 20/ }));
        await waitFor(() => expect(estimates()).toHaveLength(1));
        await settle(estimates()[0], estimate());
        await tap(p.continuar);
        await userEvent.click(await screen.findByRole('button', { name: t.confirmar }));
        expect(requests()[0].body.origin).toMatchObject({ label: sent });
        view.unmount();
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('the version of the notice is the one the database checks', () => {
    const sql = readFileSync('supabase/migrations/20261222160002_ride_one_tap_request.sql', 'utf8');
    expect(/ride_notice_version\(\).*?select '([^']+)'/.exec(sql)?.[1]).toBe(avisoCorrida.versao);
  });
});

// O35: the phone's own Back returns one question, and the addresses never go to the history
describe('the back button of the phone', () => {
  const heading = (name: string) => screen.findByRole('heading', { name });

  it('goes from the pickup to the price, to the pickup address, to the destination, and only then leaves', async () => {
    open(false);
    await userEvent.type(await screen.findByRole('combobox', { name: 'Destino' }), 'rua b');
    await userEvent.click(await screen.findByRole('option', { name: /Rua B, 20/ }));
    await heading('De onde você sai?');
    await userEvent.type(screen.getByRole('combobox', { name: 'Embarque' }), 'rua b');
    await userEvent.click(await screen.findByRole('option', { name: /Rua B, 20/ }));
    // The same place twice: the first question comes back with one tap, instead of the page before
    await phoneBack();
    await heading('De onde você sai?');
    expect(screen.getByText(/Rua B, 20/)).toBeInTheDocument();
    await phoneBack();
    await heading('Para onde?');
    expect(screen.getByRole('combobox', { name: 'Destino' })).toHaveValue('rua b');
    await phoneBack();
    expect(screen.getByText('Outra página')).toBeInTheDocument();
  });

  it('leaves the pickup step with the price still there', async () => {
    await toPickup();
    await phoneBack();
    expect(await heading('Confira os pontos')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: p.continuar })).toBeInTheDocument();
    expect(estimates()).toHaveLength(1);
  });

  it('closes the map of the pickup without changing it', async () => {
    await toPickup();
    await tap(t.ajustar);
    await heading('Confirmar embarque');
    await phoneBack();
    expect(await heading(t.titulo)).toBeInTheDocument();
    expect(screen.getByText('Rua A, 10 — Centro')).toBeInTheDocument();
  });

  it('after moving the point, Back never brings the old one again', async () => {
    await toPickup();
    await tap(t.ajustar);
    await userEvent.click(screen.getByRole('button', { name: 'Usar este ponto' }));
    expect(await heading(t.titulo)).toBeInTheDocument();
    expect(screen.queryByText(/Rua A, 10/)).not.toBeInTheDocument();
    await phoneBack();
    expect(await heading('Confira os pontos')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(busca.pontoNoMapa))).toBeInTheDocument();
    expect(screen.queryByText(/Rua A, 10/)).not.toBeInTheDocument();
  });

  it('refuses the higher price, as the button on the screen does', async () => {
    await toPickup();
    await tap(t.confirmar);
    await settle(requests()[0], { status: 'price_changed', quote_id: 'q', total_cents: 2600 });
    expect(state.answers.declined).toBeUndefined();
    await phoneBack();
    expect(state.answers.declined).toEqual({ p_quote: 'q', p_accept: false });
  });

  it('refuses a higher price that arrives after the step was left', async () => {
    await toPickup();
    await tap(t.confirmar);
    await phoneBack();
    await settle(requests()[0], { status: 'price_changed', quote_id: 'q', total_cents: 2600 });
    expect(state.answers.declined).toEqual({ p_quote: 'q', p_accept: false });
  });

  it('a late answer leaves the person on the page they went to', async () => {
    await toPickup();
    await tap(t.confirmar);
    await tap('Sair daqui');
    expect(screen.getByTestId('onde')).toHaveTextContent('/entrar');
    await settle(requests()[0], { status: 'requested', ride_id: 'r' });
    expect(screen.getByTestId('onde')).toHaveTextContent('/entrar');
  });

  it('after a reload in the middle, one Back leaves the old questions behind', async () => {
    const old = (n: number) => ({ pathname: '/corridas', state: { trilha: { id: 'antes', n } } });
    render(<MemoryRouter initialIndex={4} initialEntries={['/antes', '/corridas', old(1), old(2), old(3)]}><Where /><Routes>
      <Route path="/corridas" element={<Corridas />} /><Route path="/antes" element={<p>Outra página</p>} /></Routes></MemoryRouter>);
    await heading('Para onde?');
    await phoneBack();
    expect(await screen.findByText('Outra página')).toBeInTheDocument();
  });

  it('after the ride is asked for, there is no question left to go back to', async () => {
    await toPickup();
    await tap(t.confirmar);
    await settle(requests()[0], { status: 'requested', ride_id: 'r' });
    expect(screen.getByText(t.procurando)).toBeInTheDocument();
    await phoneBack();
    expect(screen.getByText('Outra página')).toBeInTheDocument();
  });

  it('keeps no address in the history', async () => {
    const seen: unknown[] = [];
    const History = () => { seen.push(useLocation().state); return null; };
    render(<MemoryRouter initialEntries={['/corridas']}><History /><Routes><Route path="/corridas" element={<Corridas />} /></Routes></MemoryRouter>);
    await userEvent.type(await screen.findByRole('combobox', { name: 'Destino' }), 'rua b');
    await userEvent.click(await screen.findByRole('option', { name: /Rua B, 20/ }));
    await heading('De onde você sai?');
    expect(seen.some(Boolean)).toBe(true);
    expect(JSON.stringify(seen)).not.toMatch(/Rua|-23\.|-46\./);
  });
});

describe('a price that was left without an answer', () => {
  const quote = (extra: object = {}) => ({
    id: 'q', booking_id: null, status: 'awaiting_consent', expires_at: new Date(Date.now() + 240_000).toISOString(), total_cents: 2600,
    required_from_me: true, accepted_by_me: false, all_accepted: false, scheduled_at: null,
    legs: [{ seq: 1, payer: 'passenger', origin: 'Rua A, 10', destination: 'Rua B, 20', pickup_at: new Date().toISOString() }], ...extra,
  });
  const ask = (extra?: object) => { state.answers.ride_dashboard = { ...network, quotes: [quote(extra)] }; open(false); };

  it('asks on the simple screen, and one tap refuses it', async () => {
    ask();
    expect(await screen.findByRole('heading', { name: novoPreco.titulo })).toBeInTheDocument();
    expect(screen.getByText(/R\$\s26,00/, { selector: 'strong' })).toBeInTheDocument();
    expectAccessibleScreen();
    state.answers.ride_dashboard = network;
    await tap(novoPreco.naoQuero);
    expect(state.answers.declined).toEqual({ p_quote: 'q', p_accept: false });
    expect(await screen.findByRole('heading', { name: 'Para onde?' })).toBeInTheDocument();
  });

  it('accepts it with the price on the button', async () => {
    ask();
    await userEvent.click(await screen.findByRole('button', { name: /Pedir por R\$\s26,00/ }));
    expect(state.answers.declined).toEqual({ p_quote: 'q', p_accept: true });
  });

  it('after a lost answer says that nothing is known, and reads the rides again', async () => {
    ask();
    await screen.findByRole('heading', { name: novoPreco.titulo });
    state.answers.lost = 'Failed to fetch';
    const reads = state.rpcs.filter(name => name === 'ride_dashboard').length;
    await userEvent.click(screen.getByRole('button', { name: /Pedir por/ }));
    expect(await screen.findByText(t.semResposta)).toBeInTheDocument();
    expect(screen.queryByText(novoPreco.explica)).not.toBeInTheDocument();
    expect(state.rpcs.filter(name => name === 'ride_dashboard').length).toBe(reads + 1);
  });

  it('once accepted, never says again that nothing was asked for, even if the rides are not read', async () => {
    ask();
    await userEvent.click(await screen.findByRole('button', { name: /Pedir por/ }));
    expect(await screen.findByRole('heading', { name: t.pedido })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: novoPreco.naoQuero })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.acompanhar })).toBeInTheDocument();
  });

  it.each([
    ['somebody else pays', { funding: { role: 'rider', kind: 'mandate' }, total_cents: null }],
    ['it waits for another person', { accepted_by_me: true }],
    ['there are two trips', { legs: [quote().legs[0], quote().legs[0]] }],
    ['it is for another hour', { legs: [{ ...quote().legs[0], pickup_at: new Date(Date.now() + 7_200_000).toISOString() }] }],
    ['something was added to it', { legs: [{ ...quote().legs[0], extras_cents: 500 }] }],
  ])('stays on the full page when %s', async (_, extra) => {
    ask(extra);
    expect(await screen.findByRole('heading', { level: 1, name: /^Corridas/ })).toBeVisible();
    expect(screen.queryByRole('heading', { name: novoPreco.titulo })).not.toBeInTheDocument();
  });
});
