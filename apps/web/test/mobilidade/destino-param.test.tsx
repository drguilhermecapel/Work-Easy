import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { safeNext } from '../../lib/navigation';

// The "destino" query parameter the Home's ride entry sends to /corridas: a search text for the destination
// point of a signed-in passenger's planner, never coordinates, used once and then dropped from the address.
// The visitor page keeps it only in its sign-in link; the demo ignores it.

const world = vi.hoisted(() => ({
  signedIn: true,
  mode: 'backend',
  answers: {} as Record<string, unknown>,
  calls: [] as [name: string, args: Record<string, unknown> | undefined][],
}));
vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: world.mode, loading: false, isAuthenticated: world.signedIn, authUser: world.signedIn ? { id: 'pessoa' } : null }),
}));
vi.mock('../../services/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/client')>()),
  db: () => ({
    rpc: async (name: string, args?: Record<string, unknown>) => {
      world.calls.push([name, args]);
      return { data: world.answers[name] ?? null, error: null };
    },
  }),
}));
vi.mock('../../components/mobility/LocalRideMap', () => {
  const Map = () => <figure aria-label="Mapa" />;
  return { default: Map, LocalRideMap: Map };
});

const { default: Corridas } = await import('../../pages/mobilidade/Corridas');

const dashboard = {
  enabled: true, quote_enabled: true, dispatch_enabled: true, simulation: true, areas: ['Saúde', 'Jabaquara'],
  extra_options: [], driver: null, rides: [], quotes: [], reviews: [], offers: [],
};
const Where = () => {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
};
const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Where />
      <Routes>
        <Route path="/corridas" element={<Corridas />} />
      </Routes>
    </MemoryRouter>,
  );
const where = () => screen.getByTestId('where').textContent;
// The request opens below the "Para onde?" field of the page; its destination point is the group "Para onde".
const field = () => screen.findByRole('textbox', { name: 'Para onde?' });
const planner = () => document.getElementById('planejar-corrida');
const point = async (name: string) => within(await screen.findByRole('group', { name }));
/** The coordinates of a point: closed by default, read through the manual disclosure. */
const coordinates = (group: ReturnType<typeof within>) => {
  expect(group.queryByLabelText('Latitude')).toBeNull();
  fireEvent.click(group.getByRole('button', { name: 'Informar coordenadas' }));
  return [group.getByLabelText('Latitude'), group.getByLabelText('Longitude')];
};
const called = (name: string) => world.calls.filter(([call]) => call === name);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  world.signedIn = true;
  world.mode = 'backend';
  world.calls = [];
  world.answers = {
    ride_dashboard: dashboard,
    ride_my_accounts: [],
    ride_my_companions: { companions: [], mandates: [], invites: [] },
    ride_my_rider_invites: [],
    ride_route_cases: [],
    ride_search_places: [],
    ride_passenger_updates: { external_available: false, forward: false, items: [] },
  };
});

describe('/corridas?destino=', () => {
  it('abre o planejador do passageiro com o texto na busca do destino, sem coordenadas', async () => {
    open('/corridas?destino=' + encodeURIComponent('  Avenida Paulista, 1000  '));
    expect(await field()).toHaveValue('Avenida Paulista, 1000');
    expect(planner()).not.toHaveAttribute('hidden');
    const destination = await point('Para onde');
    expect(destination.getByLabelText('Endereço ou ponto de encontro')).toHaveValue('Avenida Paulista, 1000');
    for (const input of coordinates(destination)) expect(input).toHaveValue(null);
    expect((await point('De onde')).getByLabelText('Endereço ou ponto de encontro')).toHaveValue('');
    // The text is looked up as if it had been typed in the destination point
    await waitFor(() => expect(called('ride_search_places')).toEqual([
      ['ride_search_places', { p_search: 'Avenida Paulista, 1000', p_area: undefined }],
    ]));
  });

  it('usa o parâmetro uma vez: ele sai do endereço, os outros ficam, e o campo mantém o texto', async () => {
    open('/corridas?destino=Jabaquara&origem=home');
    await field();
    await waitFor(() => expect(where()).toBe('/corridas?origem=home'));
    const destination = await point('Para onde');
    expect(destination.getByLabelText('Endereço ou ponto de encontro')).toHaveValue('Jabaquara');
    expect(planner()).not.toHaveAttribute('hidden');
  });

  it('não lê coordenadas do parâmetro e corta o texto em 120 caracteres', async () => {
    open('/corridas?destino=' + encodeURIComponent('-23.5614,-46.6559 ' + 'a'.repeat(200)) + '&lat=-23.5&lng=-46.6');
    const destination = await point('Para onde');
    const label = destination.getByLabelText<HTMLInputElement>('Endereço ou ponto de encontro');
    expect(label.value).toHaveLength(120);
    expect(label.value.startsWith('-23.5614,-46.6559 aaa')).toBe(true);
    for (const input of coordinates(destination)) expect(input).toHaveValue(null);
    expect(destination.queryByText(/Ponto escolhido/)).toBeNull();
  });

  it('sem o parâmetro o planejador começa fechado', async () => {
    open('/corridas');
    expect(await field()).toHaveValue('');
    expect(planner()).toHaveAttribute('hidden');
    expect(screen.queryByRole('group', { name: 'Para onde' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Pedir corrida' })).toBeNull();
  });

  it('com a cotação fechada para a conta, o parâmetro não abre nada', async () => {
    world.answers.ride_dashboard = { ...dashboard, enabled: false, quote_enabled: false };
    open('/corridas?destino=Jabaquara');
    expect(await screen.findByRole('link', { name: 'Sou motorista' })).toBeVisible();
    expect(document.getElementById('planejar-corrida')).toBeNull();
    expect(screen.queryByDisplayValue('Jabaquara')).toBeNull();
    expect(called('ride_search_places')).toEqual([]);
  });

  it('o visitante vê a página pública de sempre; só o link de entrada leva o texto, para depois do login', async () => {
    world.signedIn = false;
    open('/corridas?destino=' + encodeURIComponent('Av. Paulista, 1000') + '&lat=-23.5');
    expect(await screen.findByRole('heading', { name: 'Sua corrida' })).toBeVisible();
    const login = screen.getByRole('link', { name: 'Entrar para pedir uma corrida' });
    expect(login).toHaveAttribute('href', '/entrar?next=' + encodeURIComponent('/corridas?destino=Av.%20Paulista%2C%201000'));
    // The address the login returns to is one the sign-in page accepts, and it carries nothing but the text
    expect(safeNext(new URL(login.getAttribute('href')!, 'https://x.invalid').searchParams.get('next'))).toBe('/corridas?destino=Av.%20Paulista%2C%201000');
    expect(screen.getByRole('link', { name: 'Sou motorista' })).toHaveAttribute('href', '/entrar?next=%2Fcorridas%2Fmotorista');
    expect(where()).toContain('destino=');
    expect(screen.queryByDisplayValue('Av. Paulista, 1000')).toBeNull();
    expect(world.calls).toEqual([]);
  });

  it('sem o parâmetro, o link de entrada do visitante é o de sempre', async () => {
    world.signedIn = false;
    open('/corridas');
    expect(await screen.findByRole('link', { name: 'Entrar para pedir uma corrida' })).toHaveAttribute('href', '/entrar?next=%2Fcorridas');
  });

  it('o ensaio do modo demonstração ignora o parâmetro', async () => {
    world.mode = 'demo';
    open('/corridas?destino=Jabaquara');
    expect(await screen.findByRole('heading', { name: 'Ensaio de corrida' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Para onde?' })).toBeVisible();
    expect(screen.queryByLabelText('Incluir retorno ao ponto A')).toBeNull();
    expect(screen.queryByDisplayValue('Jabaquara')).toBeNull();
    expect(world.calls).toEqual([]);
  });
});
