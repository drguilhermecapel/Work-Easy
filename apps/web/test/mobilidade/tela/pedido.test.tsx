import { readFileSync } from 'node:fs';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { avisoCorrida, embarque as t, preco as p } from '../../../copy/corrida/tela';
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
  db: () => ({ from: () => consents(), rpc: async (name: string, args?: unknown) => { state.rpcs.push(name); if (name === 'ride_consent') state.answers.declined = args; return { data: state.answers[name] ?? [], error: null }; } }),
  invokeFunction: (name: string, body: Record<string, unknown>, _timeout?: number, signal?: AbortSignal) =>
    new Promise((resolve, reject) => {
      state.calls.push({ name, body, signal, answer: resolve, refuse: (code: string) => reject({ code, message: code }) });
    }),
}));
vi.mock('../../../lib/rideStreetIndex', () => ({
  searchLocalStreets: async () => [{ label: 'Rua B, 20', context: 'Centro', lat: -23.65, lng: -46.64 }],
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
const Where = () => <output data-testid="onde">{useLocation().pathname + useLocation().search}</output>;
const open = (points = true) => render(
  <MemoryRouter initialEntries={[points ? holdRideDraft({ origin, destination, text: { origin: '', destination: '' }, active: 'destination', instruction: '' }) : '/corridas']}>
    <Where />
    <Routes><Route path="/corridas" element={<Corridas />} /><Route path="/entrar" element={<p>Entrar</p>} /></Routes>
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
  await tap(p.pedir('Comum'));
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
      await press(screen.getByRole('button', { name: p.pedir('Comum') }));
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

  it('the version of the notice is the one the database checks', () => {
    const sql = readFileSync('supabase/migrations/20261222160002_ride_one_tap_request.sql', 'utf8');
    expect(/ride_notice_version\(\).*?select '([^']+)'/.exec(sql)?.[1]).toBe(avisoCorrida.versao);
  });
});
