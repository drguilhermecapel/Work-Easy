import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { home as t } from '../../copy/cliente/home';
import { expectAccessibleScreen } from '../a11y/contract';

// The simple Home (plan SC-03): ui_journeys.cliente in opt_in and this device asked for the new screens.
const state = vi.hoisted(() => ({
  journey: 'opt_in' as 'off' | 'opt_in' | 'on',
  featured: [] as string[],
  auth: { mode: 'backend', session: null as object | null, authUser: null as { id: string } | null },
  requests: [] as Array<{ id: string; occupation_slug: string; status: string; created_at: string }>,
}));

vi.mock('../../lib/supabase', () => ({ supabase: null, backendEnabled: true }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => state.auth }));
vi.mock('../../config/features', async importOriginal => {
  const original = await importOriginal<typeof import('../../config/features')>();
  return {
    ...original,
    loadPublicSettings: () =>
      Promise.resolve({
        ...original.DEFAULT_SETTINGS,
        uiJourneys: { ...original.DEFAULT_SETTINGS.uiJourneys, cliente: state.journey },
        featuredOccupations: state.featured,
      }),
  };
});
vi.mock('../../services/requests', () => ({ listMyRequestSummaries: () => Promise.resolve(state.requests) }));
vi.mock('../../services/bookings', () => ({ listMyBookings: () => Promise.resolve([]) }));

const { default: Home } = await import('../../pages/Home');
const { shortcutSlugs } = await import('../../pages/homeSimplesModel');

const renderHome = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<Home />} />
      </Routes>
    </MemoryRouter>,
  );

const geolocation = { getCurrentPosition: vi.fn(), watchPosition: vi.fn(), clearWatch: vi.fn() };

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('we-ui', 'nova');
  localStorage.setItem('we-ui-journeys', JSON.stringify({ cliente: 'opt_in' }));
  state.journey = 'opt_in';
  state.featured = [];
  state.auth = { mode: 'backend', session: null, authUser: null };
  state.requests = [];
  vi.clearAllMocks();
  Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation });
});

describe('simple Home (plan SC-03)', () => {
  it('asks one question, with at most 12 things to touch and the launch cell as shortcuts', async () => {
    const { container } = renderHome();
    expect(await screen.findByRole('heading', { level: 1, name: t.question })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: t.question })).toBeInTheDocument();
    const touchable = container.querySelectorAll('a, button, input, select, textarea');
    expect(touchable.length).toBeLessThanOrEqual(12);
    const shortcuts = within(screen.getByRole('region', { name: t.shortcutsTitle })).getAllByRole('link');
    expect(shortcuts.map(link => link.getAttribute('href'))).toEqual(['/pedido?servico=diarista', '/pedido?servico=passadeira']);
    expect(screen.getByRole('link', { name: new RegExp(t.ride) })).toHaveAttribute('href', '/corridas');
    expect(screen.getByRole('link', { name: new RegExp(t.work) })).toHaveAttribute('href', '/para-profissionais');
    expect(screen.getByRole('link', { name: t.all })).toHaveAttribute('href', '/categorias');
    expect(screen.queryByRole('region', { name: t.ongoingTitle })).not.toBeInTheDocument();
    expect(geolocation.getCurrentPosition).not.toHaveBeenCalled();
    expect(geolocation.watchPosition).not.toHaveBeenCalled();
    expectAccessibleScreen();
  });

  it('understands a lay phrase: the first suggestion opens the request of a plumber', async () => {
    const user = userEvent.setup();
    renderHome();
    const field = await screen.findByRole('combobox', { name: t.question });
    await user.click(field);
    await user.type(field, 'minha pia está vazando');
    await vi.waitFor(() => expect(screen.getAllByRole('option')[0]).toHaveAttribute('href', '/pedido?servico=encanador'));
    expectAccessibleScreen();
  });

  it('shows the owner\'s shortcuts, at most 6, without slugs the catalogue lacks', () => {
    expect(shortcutSlugs(['eletricista-residencial-e-comercial', 'nao-existe', 'encanador', 'diarista', 'passadeira', 'pintor', 'jardineiro', 'chaveiro'])).toEqual(
      ['eletricista-residencial-e-comercial', 'encanador', 'diarista', 'passadeira', 'pintor', 'jardineiro'],
    );
    expect(shortcutSlugs([])).toEqual(['diarista', 'passadeira']);
  });

  it('puts what is going on first for a signed-in client, with one action', async () => {
    state.auth = { mode: 'backend', session: {}, authUser: { id: 'user-1' } };
    state.requests = [
      { id: 'r-old', occupation_slug: 'diarista', status: 'closed', created_at: '2030-01-01T10:00:00Z' },
      { id: 'r-1', occupation_slug: 'encanador', status: 'open', created_at: '2030-01-02T10:00:00Z' },
    ];
    renderHome();
    const card = await screen.findByRole('region', { name: t.ongoingTitle });
    expect(within(card).getByRole('link', { name: t.ongoingAction.pedido })).toHaveAttribute('href', '/pedidos/r-1');
    const order = [card, screen.getByRole('combobox', { name: t.question })];
    expect(order[0].compareDocumentPosition(order[1]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expectAccessibleScreen();
  });

  it('shows no card when nothing is open', async () => {
    state.auth = { mode: 'backend', session: {}, authUser: { id: 'user-1' } };
    state.requests = [{ id: 'r-old', occupation_slug: 'diarista', status: 'closed', created_at: '2030-01-01T10:00:00Z' }];
    renderHome();
    await screen.findByRole('heading', { level: 1, name: t.question });
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(screen.queryByRole('region', { name: t.ongoingTitle })).not.toBeInTheDocument();
  });

  it('keeps the old Home when the device did not ask for the new screens', () => {
    localStorage.removeItem('we-ui');
    renderHome();
    expect(screen.getByRole('combobox', { name: 'O que você precisa?' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: t.question })).not.toBeInTheDocument();
  });
});
