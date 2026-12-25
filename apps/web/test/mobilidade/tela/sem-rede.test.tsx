import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aviseMe, tela as t } from '../../../copy/corrida/tela';

// Plan CP-03: where the WorkEasy has no drivers, the ride screen says so before any address and offers "Avise-me".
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

const { default: Corridas } = await import('../../../pages/mobilidade/Corridas');

const closed = {
  enabled: false, quote_enabled: false, dispatch_enabled: false, simulation: false, areas: [], extra_options: [],
  driver: null, rides: [], quotes: [], reviews: [], offers: [],
};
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
  state.answers = { ride_dashboard: closed, ride_network_open: false };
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

  it('a visitor reads it before any address, on the new page and on the current one', async () => {
    state.auth = { mode: 'backend', loading: false, isAuthenticated: false, authUser: null };
    for (const screenChoice of ['nova', 'antiga']) {
      localStorage.setItem('we-ui', screenChoice);
      const view = open();
      expect(await screen.findByRole('heading', { level: 2, name: t.semRedeTitulo })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: aviseMe.entrar })).toHaveAttribute('href', '/entrar?next=%2Fcorridas');
      expect(screen.queryByRole('group', { name: 'Destino' })).not.toBeInTheDocument();
      expect(document.body).not.toHaveTextContent(/Uber|inDrive|outros? (app|aplicativo)/i);
      view.unmount();
    }
    expect(called('ride_dashboard')).toHaveLength(0);
  });

  it('with the network open, or if that reading fails, a visitor chooses the points', async () => {
    state.auth = { mode: 'backend', loading: false, isAuthenticated: false, authUser: null };
    for (const answer of [true, new Error('network')]) {
      state.answers.ride_network_open = answer;
      const view = open();
      expect(await screen.findByRole('combobox', { name: 'Destino' })).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: t.semRedeTitulo })).not.toBeInTheDocument();
      view.unmount();
    }
  });
});
