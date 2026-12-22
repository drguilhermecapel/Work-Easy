import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aviseMe, preco as p } from '../../../copy/corrida/tela';
import { holdRideDraft } from '../../../lib/rideDraft';
import { expectAccessibleScreen } from '../../a11y/contract';

// Plan CP-04: with the two points chosen, the price shows without a tap, also for a visitor where the switch allows.
type Call = { name: string; body: Record<string, unknown>; signal?: AbortSignal; answer: (data: unknown) => void; refuse: (code: string) => void };
const state = vi.hoisted(() => ({
  auth: { mode: 'backend', loading: false, isAuthenticated: true, authUser: { id: 'eu' } as { id: string } | null },
  answers: {} as Record<string, unknown>,
  rpcs: [] as string[],
  calls: [] as unknown[],
}));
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
  db: () => ({ rpc: async (name: string) => { state.rpcs.push(name); return { data: state.answers[name] ?? [], error: null }; } }),
  invokeFunction: (name: string, body: Record<string, unknown>, _timeout?: number, signal?: AbortSignal) =>
    new Promise((resolve, reject) => {
      state.calls.push({ name, body, signal, answer: resolve, refuse: (code: string) => reject({ code, message: code }) });
    }),
}));
vi.mock('../../../services/bookings', () => ({ getBooking: async () => null, listMyBookings: async () => [] }));
vi.mock('../../../components/mobility/LocalRideMap', () => ({ default: () => <figure aria-label="Mapa" />, LocalRideMap: () => <figure /> }));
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
  driver: null, rides: [], quotes: [], reviews: [], offers: [], external_apps: false, external_direct: false,
};
const origin = { label: 'Rua A, 10', context: 'Centro', lat: -23.61, lng: -46.63 };
const destination = { label: 'Rua B, 20', context: 'Centro', lat: -23.65, lng: -46.64 };
const option = (extra: object = {}) => ({ code: 'comum', label: 'Comum', fare_cents: 2350, available: true, approach_minutes: 5, duration_minutes: 12, ...extra });
const estimate = (options: object[] = [option()]) => ({
  network: true, market: 'sao-paulo', currency: 'BRL', options,
  route: { meters: 2000, minutes: 12, geometry: { type: 'LineString', coordinates: [[-46.63, -23.61], [-46.635, -23.63], [-46.64, -23.65]] } },
});
const estimates = () => (state.calls as Call[]).filter(call => call.name === 'ride-estimate');
const Where = () => <output data-testid="onde">{useLocation().pathname + useLocation().search}</output>;
const open = (points = true) => render(
  <MemoryRouter initialEntries={[points ? holdRideDraft({ origin, destination, text: { origin: '', destination: '' }, active: 'destination', instruction: '' }) : '/corridas']}>
    <Where />
    <Routes><Route path="/corridas" element={<Corridas />} /><Route path="/entrar" element={<p>Entrar</p>} /></Routes>
  </MemoryRouter>,
);
const visitor = (priceOpen: boolean) => {
  state.auth = { mode: 'backend', loading: false, isAuthenticated: false, authUser: null };
  state.answers = { ride_guest_price_open: priceOpen, ride_external_direct_public: [] };
};
const settle = async (call: Call, data: unknown) => act(async () => call.answer(data));
const price = /R\$\s23,50/;

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ corrida: 'opt_in' }));
  state.auth = { mode: 'backend', loading: false, isAuthenticated: true, authUser: { id: 'eu' } };
  state.answers = { ride_dashboard: network, ride_passenger_updates: { external_available: false, forward: false, items: [] } };
  state.rpcs = [];
  state.calls = [];
});

describe('price before the request (plan CP-04)', () => {
  it('shows price, arrival and length with no tap after the second point, sending only the coordinates', async () => {
    open();
    expect(await screen.findByText(p.calculando)).toBeInTheDocument();
    expect(estimates()).toHaveLength(1);
    expect(estimates()[0].body).toEqual({ origin: { lat: -23.61, lng: -46.63 }, destination: { lat: -23.65, lng: -46.64 } });
    await settle(estimates()[0], estimate([option({ code: 'x', label: 'Outra', available: false }), option(), option({ code: 'g', label: 'Grande', fare_cents: 9900 })]));
    const card = screen.getByText(price).closest('[role="status"]') as HTMLElement;
    expect(within(card).getByText('Comum')).toBeInTheDocument();
    expect(card).toHaveTextContent('Chega em: 5 min');
    expect(card).toHaveTextContent('Viagem: 12 min');
    expect(screen.queryByText('Outra')).not.toBeInTheDocument();
    expect(screen.queryByText('Grande')).not.toBeInTheDocument();
    expectAccessibleScreen();
  });

  it('draws the route on the map once it is open', async () => {
    open();
    await screen.findByText(p.calculando);
    await waitFor(() => expect(estimates()).toHaveLength(1));
    await settle(estimates()[0], estimate());
    await userEvent.click(screen.getByRole('button', { name: /Abrir mapa/ }));
    expect(await screen.findByLabelText('Mapa da viagem')).toHaveAttribute('data-line', '3');
  });

  it('changing the points cancels the request in flight and ignores its late answer', async () => {
    open();
    await screen.findByText(p.calculando);
    await waitFor(() => expect(estimates()).toHaveLength(1));
    await userEvent.click(screen.getByRole('button', { name: 'Inverter embarque e destino' }));
    await waitFor(() => expect(estimates()).toHaveLength(2));
    expect(estimates()[0].signal?.aborted).toBe(true);
    expect(estimates()[1].body.origin).toEqual({ lat: -23.65, lng: -46.64 });
    await settle(estimates()[1], estimate([option({ fare_cents: 3100 })]));
    await settle(estimates()[0], estimate());
    expect(screen.getByText(/R\$\s31,00/)).toBeInTheDocument();
    expect(screen.queryByText(price)).not.toBeInTheDocument();
  });

  it('where requests are not taken yet, goes on to the full request with the same points, and back to the price', async () => {
    state.answers.ride_dashboard = { ...network, dispatch_enabled: false };
    open();
    await screen.findByText(p.calculando);
    await waitFor(() => expect(estimates()).toHaveLength(1));
    await settle(estimates()[0], estimate());
    await userEvent.click(screen.getByRole('button', { name: p.pedir('Comum') }));
    expect(await screen.findByText('Pedido de Rua A, 10 a Rua B, 20')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: p.voltarAoPreco }));
    await waitFor(() => expect(estimates()).toHaveLength(2));
  });

  it('a visitor sees the price and "Entrar para pedir", which keeps the points', async () => {
    visitor(true);
    open();
    await waitFor(() => expect(estimates()).toHaveLength(1));
    await settle(estimates()[0], estimate());
    expect(screen.getByText(price)).toBeInTheDocument();
    expect(screen.queryByText(aviseMe.texto)).not.toBeInTheDocument();
    expect(state.rpcs).not.toContain('ride_dashboard');
    expectAccessibleScreen();
    await userEvent.click(screen.getByRole('button', { name: p.entrar }));
    expect(screen.getByTestId('onde')).toHaveTextContent('/entrar?next=%2Fcorridas%3Fretomar%3D');
  });

  it('with the switch off no point of a visitor leaves the device', async () => {
    visitor(false);
    open();
    expect(await screen.findByRole('button', { name: /Entrar para ver opções/ })).toBeInTheDocument();
    await waitFor(() => expect(state.rpcs).toContain('ride_guest_price_open'));
    expect(state.calls).toHaveLength(0);
  });

  it('asks for nothing with less than two points, or where the WorkEasy has no network', async () => {
    const view = open(false);
    expect(await screen.findByRole('heading', { name: 'Para onde?' })).toBeInTheDocument();
    expect(estimates()).toHaveLength(0);
    view.unmount();
    state.answers = { ride_dashboard: { ...network, enabled: false, quote_enabled: false, external_direct: true } };
    open();
    expect(await screen.findByRole('heading', { name: 'Pedir por outro aplicativo' })).toBeInTheDocument();
    expect(estimates()).toHaveLength(0);
  });

  it('says plainly when there is no network here, nobody free, no road, or a limit', async () => {
    open();
    await screen.findByText(p.calculando);
    await waitFor(() => expect(estimates()).toHaveLength(1));
    await settle(estimates()[0], { network: false });
    expect(screen.getByText(p.semMotoristasAqui)).toBeInTheDocument();
    expect(screen.getByText(aviseMe.texto)).toBeInTheDocument();
    const swap = () => userEvent.click(screen.getByRole('button', { name: 'Inverter embarque e destino' }));
    await swap();
    await settle(estimates()[1], estimate([option({ available: false, approach_minutes: null })]));
    expect(screen.getByText(p.ninguemLivre)).toBeInTheDocument();
    expect(screen.queryByText(price)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: p.tentarDeNovo }));
    expect(estimates()).toHaveLength(3);
    await act(async () => estimates()[2].refuse('route_unavailable'));
    expect(screen.getByRole('alert')).toHaveTextContent(p.semCaminho);
    await swap();
    await act(async () => estimates()[3].refuse('rate_limited'));
    expect(screen.getByRole('alert')).toHaveTextContent(p.limite);
    expect(screen.queryByRole('button', { name: p.tentarDeNovo })).not.toBeInTheDocument();
  });

  it('a visitor over the limit is asked to sign in', async () => {
    visitor(true);
    open();
    await waitFor(() => expect(estimates()).toHaveLength(1));
    await act(async () => estimates()[0].refuse('rate_limited'));
    expect(screen.getByRole('alert')).toHaveTextContent(p.entreParaVer);
    expect(screen.getByRole('button', { name: p.entrar })).toBeInTheDocument();
  });
});
