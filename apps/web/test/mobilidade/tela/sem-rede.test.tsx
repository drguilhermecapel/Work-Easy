import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aviseMe, tela as t } from '../../../copy/corrida/tela';

// Plan CP-03: where the WorkEasy has no drivers, the ride screen ends in "Avise-me" or in another app.
const state = vi.hoisted(() => ({
  auth: { mode: 'backend', loading: false, isAuthenticated: true, authUser: { id: 'eu' } as { id: string } | null },
  answers: {} as Record<string, unknown>,
  calls: [] as [string, unknown][],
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
  db: () => ({
    rpc: async (name: string, args?: unknown) => {
      state.calls.push([name, args]);
      const value = state.answers[name];
      if (value instanceof Error) return { data: null, error: { code: 'P0001', message: value.message } };
      return { data: typeof value === 'function' ? value(args) : value ?? null, error: null };
    },
  }),
}));
vi.mock('../../../components/mobility/LocalRideMap', () => ({ default: () => <figure aria-label="Mapa" /> }));

const { default: Corridas } = await import('../../../pages/mobilidade/Corridas');
const { default: ExternalRideApps } = await import('../../../components/mobility/ExternalRideApps');

const closed = {
  enabled: false, quote_enabled: false, dispatch_enabled: false, simulation: false, areas: [], extra_options: [],
  driver: null, rides: [], quotes: [], reviews: [], offers: [], external_apps: false, external_direct: false,
};
const apps = [{ code: 'uber', has_prefill: true, estimate: null }, { code: 'indrive', has_prefill: false, estimate: null }];
const called = (name: string) => state.calls.filter(([call]) => call === name);
const geolocation = { getCurrentPosition: vi.fn(), watchPosition: vi.fn(), clearWatch: vi.fn() };
const at = (lat: number, lng: number) => geolocation.getCurrentPosition.mockImplementation(ok => ok({ coords: { latitude: lat, longitude: lng } }));

const open = () => render(<MemoryRouter initialEntries={['/corridas']}><Routes><Route path="/corridas" element={<Corridas />} /></Routes></MemoryRouter>);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ corrida: 'opt_in' }));
  state.auth = { mode: 'backend', loading: false, isAuthenticated: true, authUser: { id: 'eu' } };
  state.answers = { ride_dashboard: closed, ride_external_direct_public: [] };
  state.calls = [];
  geolocation.getCurrentPosition.mockReset();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation });
});

describe('ride screen without drivers (plan CP-03)', () => {
  it('"Avise-me" is the main action and keeps only the region, rounded to 2 places', async () => {
    const user = userEvent.setup();
    state.answers.ride_notify_me = ({ p_point }: { p_point: { lat: number; lng: number } }) => ({ ...p_point, created: true });
    at(-23.587412, -46.636719);
    open();
    expect(await screen.findByRole('heading', { level: 2, name: t.semRedeTitulo })).toBeInTheDocument();
    expect(geolocation.getCurrentPosition).not.toHaveBeenCalled();
    const section = screen.getByRole('region', { name: aviseMe.titulo });
    await user.click(within(section).getByRole('button', { name: aviseMe.acao }));
    expect(await within(section).findByText(aviseMe.pronto)).toBeInTheDocument();
    expect(called('ride_notify_me')).toEqual([['ride_notify_me', { p_point: { lat: -23.59, lng: -46.64 } }]]);
  });

  it('a repeated request says so, and the person can cancel', async () => {
    const user = userEvent.setup();
    state.answers.ride_notify_me = { lat: -23.59, lng: -46.64, created: false };
    state.answers.ride_notify_me_cancel = 1;
    at(-23.5874, -46.6367);
    open();
    await user.click(await screen.findByRole('button', { name: aviseMe.acao }));
    expect(await screen.findByText(aviseMe.jaEstava)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: aviseMe.cancelar }));
    expect(await screen.findByText(aviseMe.cancelado)).toBeInTheDocument();
    expect(called('ride_notify_me_cancel')).toHaveLength(1);
  });

  it('without the position nothing is sent and the screen says why', async () => {
    const user = userEvent.setup();
    geolocation.getCurrentPosition.mockImplementation((_ok, fail) => fail({ code: 1 }));
    open();
    await user.click(await screen.findByRole('button', { name: aviseMe.acao }));
    expect(await screen.findByRole('alert')).toHaveTextContent(aviseMe.semPosicao);
    expect(called('ride_notify_me')).toHaveLength(0);
  });

  it('the sixth region is refused with a plain sentence', async () => {
    const user = userEvent.setup();
    state.answers.ride_notify_me = new Error('rate_limited');
    at(-23.5, -46.6);
    open();
    await user.click(await screen.findByRole('button', { name: aviseMe.acao }));
    expect(await screen.findByRole('alert')).toHaveTextContent(aviseMe.limite);
  });

  it('a visitor is sent to sign in for "Avise-me" and, with the switch off, sees no app list', async () => {
    state.auth = { mode: 'backend', loading: false, isAuthenticated: false, authUser: null };
    open();
    expect(await screen.findByRole('link', { name: aviseMe.entrar })).toHaveAttribute('href', '/entrar?next=%2Fcorridas');
    await waitFor(() => expect(called('ride_external_direct_public')).toHaveLength(1));
    expect(screen.queryByRole('heading', { name: 'Pedir por outro aplicativo' })).not.toBeInTheDocument();
    expect(called('ride_dashboard')).toHaveLength(0);
  });

  it('with the switch on, a visitor gets the app list without price, logo or the word "parceiro"', async () => {
    state.auth = { mode: 'backend', loading: false, isAuthenticated: false, authUser: null };
    state.answers.ride_external_direct_public = apps;
    const { container } = open();
    expect(await screen.findByRole('heading', { name: 'Pedir por outro aplicativo' })).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).not.toMatch(/parceir/i);
    expect(container.textContent).not.toMatch(/R\$/);
    expect(called('ride_external_direct_options')).toHaveLength(0);
  });

  it('a visitor opens the chosen app in one tap, and nothing is recorded', async () => {
    const user = userEvent.setup();
    state.answers.ride_external_direct_public = apps;
    const page = document.implementation.createHTMLDocument('');
    const went = vi.fn();
    page.addEventListener('click', event => { went((event.target as HTMLAnchorElement).href); event.preventDefault(); });
    vi.spyOn(window, 'open').mockImplementation(() => ({ document: page, opener: window, closed: false, close: vi.fn() }) as unknown as Window);
    const points = {
      origin: { latitude: -23.5874, longitude: -46.6367, label: 'Rua A' },
      destination: { latitude: -23.5613, longitude: -46.6559, label: 'Avenida Paulista' },
    };
    render(<ExternalRideApps routeId="visita" points={points} level={3} visitor />);
    await user.click(await screen.findByRole('button', { name: 'Abrir no Uber' }));
    await waitFor(() => expect(went).toHaveBeenCalledTimes(1));
    expect(went.mock.calls[0][0]).toMatch(/^https:\/\/m\.uber\.com\//);
    expect(called('ride_external_direct_handoff')).toHaveLength(0);
    expect(called('ride_external_direct_options')).toHaveLength(0);
  });
});
