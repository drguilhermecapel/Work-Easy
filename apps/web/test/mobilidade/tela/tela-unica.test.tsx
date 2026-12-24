import { act, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { caminho } from '../../../copy/corrida/caminho';
import { tela as t } from '../../../copy/corrida/tela';
import { expectAccessibleScreen } from '../../a11y/contract';

// The single ride screen (plan CP-01): ui_journeys.corrida in opt_in and this device asked for the new screens.
// With the switch off, /corridas stays the current page.
const state = vi.hoisted(() => ({
  journey: 'opt_in' as 'off' | 'opt_in' | 'on',
  auth: { mode: 'backend', loading: false, isAuthenticated: true, authUser: { id: 'eu' } as { id: string } | null },
  dashboard: {} as Record<string, unknown>,
  calls: [] as string[],
}));

vi.mock('../../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => state.auth }));
vi.mock('../../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () => Promise.resolve({
      ...original.DEFAULT_SETTINGS,
      uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, corrida: state.journey },
    }),
  };
});
vi.mock('../../../services/client', async importOriginal => ({
  ...(await importOriginal<typeof import('../../../services/client')>()),
  db: () => ({
    rpc: async (name: string) => {
      state.calls.push(name);
      return { data: name === 'ride_dashboard' ? state.dashboard : name in ANSWERS ? ANSWERS[name] : [], error: null };
    },
  }),
}));
vi.mock('../../../services/bookings', () => ({ getBooking: async () => null, listMyBookings: async () => [] }));
vi.mock('../../../components/mobility/RideCityMap', () => {
  const Map = ({ label }: { label?: string }) => <figure aria-label={label ?? 'Mapa'} />;
  return { default: Map };
});

await import('../../../components/mobility/screen/RideTripStep');
const { default: Corridas } = await import('../../../pages/mobilidade/Corridas');

// These answer one object, or nothing, about a leg: a list here broke the panels that finished reading in time
const ANSWERS: Record<string, unknown> = {
  ride_amendment_state: {
    status: 'boarded', can_propose: false, can_reschedule: false, anchor: null, origin_area: null, destination_area: null, current_cents: null, changes: [],
  },
  ride_block_state: null, ride_navigation_data: null, ride_progress: null, ride_safety_status: null,
};
const closed = {
  enabled: false, quote_enabled: false, dispatch_enabled: false, simulation: false, areas: [], extra_options: [],
  driver: null, rides: [], quotes: [], reviews: [], offers: [], external_apps: false, external_direct: false,
};
const OLD_LINKS = [/modalidades/i, /família/i, /^empresa$/i, /^frota$/i, /ver exemplo/i, /ensaio/i];

const open = (path = '/corridas') => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/corridas" element={<Corridas />} />
      <Route path="/atendimentos/:id/mobilidade" element={<Corridas />} />
    </Routes>
  </MemoryRouter>,
);
const noOldLinks = () => {
  for (const name of OLD_LINKS) expect(screen.queryByRole('link', { name })).not.toBeInTheDocument();
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ corrida: 'opt_in' }));
  state.journey = 'opt_in';
  state.auth = { mode: 'backend', loading: false, isAuthenticated: true, authUser: { id: 'eu' } };
  state.dashboard = closed;
  state.calls = [];
});

describe('single ride screen (plan CP-01)', () => {
  it('with the switch off keeps the current page', async () => {
    localStorage.clear();
    state.journey = 'off';
    open();
    expect(await screen.findByText('Novas cotações estão indisponíveis neste ambiente.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver modalidades e disponibilidade' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: t.semRedeTitulo })).not.toBeInTheDocument();
  });

  it('without a network says so plainly, with one way out and driving under "Mais opções"', async () => {
    open();
    expect(await screen.findByRole('heading', { level: 2, name: t.semRedeTitulo })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: t.titulo })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(t.semRedeTexto);
    expect(screen.getByRole('link', { name: t.voltarInicio })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: new RegExp(t.queroDirigir) })).toHaveAttribute('href', '/motorista');
    expect(screen.getByText(t.maisOpcoes).closest('details')).not.toHaveAttribute('open');
    noOldLinks();
    expect(screen.queryByText(/cotação|trecho|plantão/i)).not.toBeInTheDocument();
    expectAccessibleScreen();
  });

  it('with other apps open asks "Para onde?" and shows a single privacy line', async () => {
    state.dashboard = { ...closed, external_direct: true };
    const { container } = open();
    expect(await screen.findByRole('heading', { level: 2, name: 'Para onde?' })).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Destino' })).getByRole('combobox')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Pedir por outro aplicativo' })).toBeInTheDocument();
    expect(screen.getAllByText(t.privacidade)).toHaveLength(1);
    expect(container.querySelectorAll('#journey-map-info')).toHaveLength(1);
    expect(screen.queryByText(/OpenFreeMap recebe seu IP/)).not.toBeVisible();
    const note = screen.getByText(t.privacidade).closest('details')!;
    expect(within(note).getByText(t.saibaMais)).toBeInTheDocument();
    expect(within(note).getByRole('link', { name: t.creditoOsm })).toBeInTheDocument();
    noOldLinks();
    expectAccessibleScreen();
  });

  it('lets a visitor choose the points first, without reading the dashboard', async () => {
    state.auth = { mode: 'backend', loading: false, isAuthenticated: false, authUser: null };
    open();
    expect(await screen.findByRole('button', { name: /Entrar para buscar endereços/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: new RegExp(t.queroDirigir) })).toHaveAttribute('href', '/entrar?next=%2Fmotorista');
    expect(state.calls).not.toContain('ride_dashboard');
    noOldLinks();
    expectAccessibleScreen();
  });

  it('while a ride of its own is under way the trip step follows it (plan CP-08)', async () => {
    state.dashboard = {
      ...closed,
      rides: [{ id: 'r1', booking_id: null, passenger_id: 'eu', in_my_journeys: true, scheduled_at: null,
        legs: [{ id: 'l1', seq: 1, status: 'boarded', origin: 'Rua A', destination: 'Rua B', payer: 'passenger', can_cancel: true }] }],
    };
    open();
    expect(await screen.findByRole('region', { name: caminho.emViagem })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Viagem atual' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: t.semRedeTitulo })).not.toBeInTheDocument();
  });

  it('a ride with more than one leg stays on the current page', async () => {
    const leg = { seq: 1, status: 'boarded', origin: 'Rua A', destination: 'Rua B', payer: 'passenger', can_cancel: true };
    state.dashboard = {
      ...closed,
      rides: [{ id: 'r1', booking_id: null, passenger_id: 'eu', in_my_journeys: true, scheduled_at: null,
        legs: [{ ...leg, id: 'l1' }, { ...leg, id: 'l2', seq: 2, status: 'requested' }] }],
    };
    open();
    expect(await screen.findByRole('region', { name: 'Viagem atual' })).toBeInTheDocument();
    // The panels of the leg read after the page draws: the ride must still be there once they answered
    await waitFor(() => expect(state.calls).toEqual(expect.arrayContaining(Object.keys(ANSWERS))));
    await act(async () => {});
    expect(screen.getByRole('region', { name: 'Viagem atual' })).toBeInTheDocument();
  });

  it("a professional's transport to a booking stays on the current page", async () => {
    open('/atendimentos/abc/mobilidade');
    expect(await screen.findByRole('heading', { level: 1, name: /Transporte do profissional/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: t.semRedeTitulo })).not.toBeInTheDocument();
  });
});
