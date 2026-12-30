import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tela } from '../../copy/corrida/tela';

// The "destino" query parameter of old links to /corridas: a search text for the destination, never coordinates, used
// once and then dropped from the address. The login return path includes only a one-time handle, and the example ignores it.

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
vi.mock('../../components/mobility/RideCityMap', () => {
  const Map = () => <figure aria-label="Mapa" />;
  return { default: Map };
});

const { default: Corridas } = await import('../../pages/mobilidade/Corridas');
const { default: Ensaio } = await import('../../pages/mobilidade/Ensaio');
const { default: PassengerArea } = await import('../../pages/mobilidade/PassengerArea');
await import('../../pages/mobilidade/RideScreen');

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
        <Route path="/corridas/ensaio" element={<Ensaio />} />
        <Route path="/entrar" element={<p>Login</p>} />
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
    ride_network_open: true,
    ride_my_accounts: [],
    ride_my_companions: { companions: [], mandates: [], invites: [] },
    ride_my_rider_invites: [],
    ride_route_cases: [],
    ride_search_places: [],
    ride_passenger_updates: { external_available: false, forward: false, items: [] },
  };
});

/** The page with every option of a ride, which the ride screen hands the text to. */
const openFull = (destination = '') => render(<MemoryRouter><PassengerArea id={null} userId="pessoa" destination={destination} /></MemoryRouter>);

describe('/corridas?destino=', () => {
  it('usa o texto uma vez: ele vai para o campo do destino e sai do endereço, os outros parâmetros ficam', async () => {
    open('/corridas?destino=' + encodeURIComponent('  Avenida Paulista, 1000  ') + '&origem=home');
    expect(await screen.findByDisplayValue('Avenida Paulista, 1000')).toBeVisible();
    await waitFor(() => expect(where()).toBe('/corridas?origem=home'));
    expect(screen.getByDisplayValue('Avenida Paulista, 1000')).toBeVisible();
  });

  it('corta o texto em 120 caracteres e não lê as coordenadas do endereço', async () => {
    open('/corridas?destino=' + encodeURIComponent('-23.5614,-46.6559 ' + 'a'.repeat(200)) + '&lat=-23.5&lng=-46.6');
    const text = await screen.findByDisplayValue<HTMLInputElement>(/^-23\.5614,-46\.6559 aaa/);
    expect(text.value).toHaveLength(120);
    expect(called('ride_estimate')).toEqual([]);
  });

  it('com a cotação fechada para a conta, o parâmetro não abre nada', async () => {
    world.answers.ride_dashboard = { ...dashboard, enabled: false, quote_enabled: false };
    open('/corridas?destino=Jabaquara');
    expect(await screen.findByRole('heading', { name: tela.semRedeTitulo })).toBeVisible();
    expect(document.getElementById('planejar-corrida')).toBeNull();
    expect(screen.queryByDisplayValue('Jabaquara')).toBeNull();
    expect(called('ride_search_places')).toEqual([]);
  });

  // From here to the sign-in, with the points kept in the device and only a handle in the address: tela/estimativa.test.tsx
  it('o visitante vê o texto no campo, fora do endereço, e nada dele vai para o servidor', async () => {
    world.signedIn = false;
    open('/corridas?destino=' + encodeURIComponent('Av. Paulista, 1000') + '&lat=-23.5');
    expect(await screen.findByDisplayValue('Av. Paulista, 1000')).toBeVisible();
    await waitFor(() => expect(where()).toBe('/corridas?lat=-23.5'));
    expect(world.calls.every(([, args]) => args === undefined)).toBe(true);
  });

  it('o exemplo ignora o parâmetro', async () => {
    world.mode = 'demo';
    open('/corridas?exemplo=1&destino=Jabaquara');
    expect(await screen.findByRole('heading', { name: 'Ensaio de corrida' })).toBeVisible();
    expect(where()).toBe('/corridas/ensaio');
    expect(screen.queryByDisplayValue('Jabaquara')).toBeNull();
    expect(world.calls).toEqual([]);
  });
});

describe('a página com todas as opções', () => {
  it('abre o planejador do passageiro com o texto na busca do destino, sem coordenadas', async () => {
    openFull('Avenida Paulista, 1000');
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

  it('um texto com cara de coordenadas é só texto: nenhum ponto sai dele', async () => {
    openFull('-23.5614,-46.6559');
    const destination = await point('Para onde');
    const label = destination.getByLabelText<HTMLInputElement>('Endereço ou ponto de encontro');
    expect(label).toHaveValue('-23.5614,-46.6559');
    for (const input of coordinates(destination)) expect(input).toHaveValue(null);
    expect(destination.queryByText(/Ponto escolhido/)).toBeNull();
  });

  it('sem texto o planejador começa fechado', async () => {
    openFull();
    expect(await field()).toHaveValue('');
    expect(planner()).toHaveAttribute('hidden');
    expect(screen.queryByRole('group', { name: 'Para onde' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Pedir corrida' })).toBeNull();
  });
});
