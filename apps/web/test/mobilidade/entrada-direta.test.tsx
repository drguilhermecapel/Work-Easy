import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { expectAccessibleScreen } from '../a11y/contract';
import { holdRideDraft, readRideDraft } from '../../lib/rideDraft';
import { AppError } from '../../lib/errors';
import { searchLocalStreets } from '../../lib/rideStreetIndex';
import { reverseWorldPlace } from '../../services/rideLocalMap';

// Direct entry of the Central de Mobilidade on /corridas: any two addresses, then another ride app
// opens with them, where the WorkEasy network takes no request (module and quote off). The services
// are the real ones; only the transport is a fake that records each call by name. The addresses come
// from this app's own server (ride-geocode); the two points never go to the database functions.

type Args = Record<string, unknown> | undefined;
const world = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  calls: [] as [name: string, args: Record<string, unknown> | undefined][],
}));
const answer = (name: string, args: Args) => {
  world.calls.push([name, args]);
  const value = world.answers[name];
  if (value instanceof Error) throw value;
  return typeof value === 'function' ? value(args) : (value ?? null);
};
vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../lib/rideStreetIndex', () => ({ searchLocalStreets: vi.fn() }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', loading: false, isAuthenticated: true, authUser: { id: 'pessoa' } }),
}));
vi.mock('../../services/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../services/client')>()),
  db: () => ({
    rpc: async (name: string, args?: Record<string, unknown>) => {
      try {
        return { data: answer(name, args), error: null };
      } catch (err) {
        return { data: null, error: { code: 'P0001', message: (err as Error).message } };
      }
    },
  }),
  invokeFunction: async (name: string, body?: Record<string, unknown>) => answer('fn:' + name, body),
}));
vi.mock('../../components/mobility/LocalRideMap', () => {
  const Map = ({ label }: { label?: string }) => <figure aria-label={label ?? 'Mapa'} />;
  return { default: Map, LocalRideMap: Map };
});

const { default: Corridas } = await import('../../pages/mobilidade/Corridas');

// A deployment without a network of its own: nothing can be quoted here.
const dashboard = {
  enabled: false, quote_enabled: false, dispatch_enabled: false, simulation: false, areas: [],
  extra_options: [], driver: null, rides: [], quotes: [], reviews: [], offers: [],
};
const paris = { label: 'Tour Eiffel', context: 'Paris, France', lat: 48.8584, lng: 2.2945, osm_type: 'relation', osm_id: 7, area: null };
const louvre = { label: 'Musée du Louvre', context: 'Paris, France', lat: 48.8606, lng: 2.3376, osm_type: 'way', osm_id: 9, area: null };
const geocode = ({ q }: { q?: string }) => ({ places: /louvre/i.test(q ?? '') ? [louvre] : /eiffel/i.test(q ?? '') ? [paris] : [] });
const options = [
  { code: 'uber', has_prefill: true, estimate: null },
  { code: '99', has_prefill: true, estimate: null },
  { code: 'indrive', has_prefill: false, estimate: null },
];
const UBER_LINK =
  'https://m.uber.com/looking' +
  '?pickup=%7B%22latitude%22%3A48.8584%2C%22longitude%22%3A2.2945%2C%22addressLine1%22%3A%22Tour%20Eiffel%2C%20Paris%2C%20France%22%7D' +
  '&drop[0]=%7B%22latitude%22%3A48.8606%2C%22longitude%22%3A2.3376%2C%22addressLine1%22%3A%22Mus%C3%A9e%20du%20Louvre%2C%20Paris%2C%20France%22%7D';
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const called = (name: string) => world.calls.filter(([call]) => call === name);
const went = vi.fn();
let tab: { document: Document; opener: unknown; closed: boolean; close: ReturnType<typeof vi.fn> };
function blankTab() {
  const page = document.implementation.createHTMLDocument('');
  page.addEventListener('click', (event) => {
    const link = event.target as HTMLAnchorElement;
    went(link.href, link.rel);
    event.preventDefault();
  });
  return { document: page, opener: window as unknown, closed: false, close: vi.fn() };
}
const page = () =>
  render(
    <MemoryRouter initialEntries={['/corridas']}>
      <Routes>
        <Route path="/corridas" element={<Corridas />} />
      </Routes>
    </MemoryRouter>,
  );
const group = (name: string) => screen.getByRole('group', { name });
/** Types an address in one of the two fields and picks the suggestion with that label. */
async function pick(user: ReturnType<typeof userEvent.setup>, end: 'Embarque' | 'Destino', text: string, label: string) {
  await user.type(within(group(end)).getByLabelText('Endereço, lugar ou ponto de encontro'), text);
  await user.click(within(group(end)).getByRole('button', { name: 'Buscar endereço com Geoapify' }));
  await user.click(await within(group(end)).findByRole('button', { name: new RegExp('^' + label) }));
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  world.calls = [];
  vi.mocked(searchLocalStreets).mockResolvedValue([]);
  went.mockReset();
  tab = blankTab();
  vi.spyOn(window, 'open').mockImplementation(() => tab as unknown as Window);
  world.answers = {
    ride_dashboard: { ...dashboard, external_apps: false, external_direct: true },
    ride_external_direct_options: options,
    ride_external_direct_handoff: ({ p_app }: { p_app: string }) => ({ id: 'h1', app: p_app, has_prefill: p_app !== 'indrive', replayed: false, origin: null, destination: null }),
    'fn:ride-geocode': geocode,
    ride_passenger_updates: { external_available: false, forward: false, items: [] },
  };
});

describe('entrada direta: dois endereços quaisquer e outro aplicativo', () => {
  it('recupera os pontos ao entrar uma única vez, sem enviar a busca automaticamente', async () => {
    const path = holdRideDraft({
      origin: paris, destination: null, text: { origin: '', destination: 'Louvre' }, active: 'destination', instruction: '',
    });
    render(<MemoryRouter initialEntries={[path]}><Corridas /></MemoryRouter>);
    await screen.findByRole('group', { name: 'Embarque' });
    expect(within(group('Embarque')).getByText('Tour Eiffel')).toBeVisible();
    expect(within(group('Destino')).getByRole('textbox')).toHaveValue('Louvre');
    expect(readRideDraft(path.split('=')[1])).toBeUndefined();
    expect(called('fn:ride-geocode')).toHaveLength(0);
    expect(called('ride_external_direct_options')).toHaveLength(0);
  });

  it('brings the destination typed in the Home into the destination field, and searches nothing until asked', async () => {
    render(
      <MemoryRouter initialEntries={['/corridas?destino=Mus%C3%A9e%20du%20Louvre']}>
        <Routes>
          <Route path="/corridas" element={<Corridas />} />
        </Routes>
      </MemoryRouter>,
    );
    const user = userEvent.setup();
    await screen.findByRole('heading', { name: 'Pedir por outro aplicativo' });
    expect(within(group('Destino')).getByLabelText('Endereço, lugar ou ponto de encontro')).toHaveValue('Musée du Louvre');
    expect(within(group('Embarque')).getByLabelText('Endereço, lugar ou ponto de encontro')).toHaveValue('');
    expect(called('fn:ride-geocode')).toHaveLength(0);
    await user.click(within(group('Destino')).getByRole('button', { name: 'Buscar endereço com Geoapify' }));
    expect(called('fn:ride-geocode')).toEqual([['fn:ride-geocode', { q: 'Musée du Louvre', provider: 'geoapify' }]]);
    expect(await within(group('Destino')).findByRole('button', { name: /^Musée du Louvre/ })).toBeVisible();
  });

  it('shows the request in place of the example page, and no app before both points are chosen', async () => {
    page();
    expect(await screen.findByRole('heading', { level: 2, name: 'Pedir por outro aplicativo' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Corridas' })).toBeInTheDocument();
    expect(screen.queryByText('Trajeto de exemplo')).not.toBeInTheDocument();
    expect(screen.getByText('Os aplicativos aparecem depois de escolher os dois pontos.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Outros aplicativos' })).not.toBeInTheDocument();
    expect(called('ride_external_direct_options')).toHaveLength(0);
    expect(screen.getByRole('link', { name: '© Colaboradores do OpenStreetMap' })).toHaveAttribute('href', 'https://www.openstreetmap.org/copyright');
    expect(screen.getByRole('link', { name: 'Powered by Geoapify' })).toHaveAttribute('href', 'https://www.geoapify.com/');
    expectAccessibleScreen(document.body);
  });

  it('finds an address outside Brazil, opens Uber with the two points and records only the app', async () => {
    const user = userEvent.setup();
    page();
    await screen.findByRole('heading', { name: 'Pedir por outro aplicativo' });
    await pick(user, 'Embarque', 'tour eiffel', 'Tour Eiffel');
    expect(within(group('Embarque')).getByText('Paris, France')).toBeInTheDocument();
    await pick(user, 'Destino', 'louvre', 'Musée du Louvre');
    // The destination search only transmits an approximate boarding region.
    expect(called('fn:ride-geocode').at(-1)?.[1]).toEqual({ q: 'louvre', provider: 'geoapify', near: { lat: 48.86, lng: 2.29 } });
    const section = (await screen.findByRole('heading', { level: 3, name: 'Outros aplicativos' })).closest('section') as HTMLElement;
    expect(within(section).getAllByRole('button').map((button) => button.textContent)).toEqual(['Abrir no Uber', 'Abrir no 99', 'Abrir o inDrive']);
    expect(within(section).queryByText(/R\$/)).not.toBeInTheDocument();
    expect(within(section).queryByText('estimativa WorkEasy')).not.toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: 'Abrir no Uber' }));
    await waitFor(() => expect(went).toHaveBeenCalledWith(UBER_LINK, 'noopener noreferrer'));
    const [[, args]] = called('ride_external_direct_handoff');
    expect(Object.keys(args ?? {}).sort()).toEqual(['p_app', 'p_key']);
    expect(args?.p_app).toBe('uber');
    expect(args?.p_key).toMatch(KEY);
    // No database function received a coordinate or an address.
    expect(JSON.stringify(world.calls.filter(([name]) => !name.startsWith('fn:')))).not.toMatch(/48\.8|2\.29|Eiffel|Louvre/);
    expect(await within(section).findByText(/Abrindo Uber com os pontos da viagem\./)).toBeInTheDocument();
    expectAccessibleScreen(document.body);
  });

  it('opens inDrive without any point in the address', async () => {
    const user = userEvent.setup();
    page();
    await screen.findByRole('heading', { name: 'Pedir por outro aplicativo' });
    await pick(user, 'Embarque', 'tour eiffel', 'Tour Eiffel');
    await pick(user, 'Destino', 'louvre', 'Musée du Louvre');
    await user.click(await screen.findByRole('button', { name: 'Abrir o inDrive' }));
    await waitFor(() => expect(went).toHaveBeenCalledWith('https://indrive.com/', 'noopener noreferrer'));
  });

  it('refuses the same point at both ends and lets the person change one', async () => {
    const user = userEvent.setup();
    page();
    await screen.findByRole('heading', { name: 'Pedir por outro aplicativo' });
    await pick(user, 'Embarque', 'tour eiffel', 'Tour Eiffel');
    await pick(user, 'Destino', 'tour eiffel', 'Tour Eiffel');
    expect(screen.getByRole('alert')).toHaveTextContent('O embarque e o destino são o mesmo ponto. Troque um deles.');
    expect(screen.queryByRole('heading', { name: 'Outros aplicativos' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Trocar o ponto de destino' }));
    expect(within(group('Destino')).getByLabelText('Endereço, lugar ou ponto de encontro')).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says when nothing is found, when the search is down, and takes typed coordinates instead', async () => {
    const user = userEvent.setup();
    page();
    await screen.findByRole('heading', { name: 'Pedir por outro aplicativo' });
    const origin = within(group('Embarque'));
    await user.type(origin.getByLabelText('Endereço, lugar ou ponto de encontro'), 'zzzzzz');
    await user.click(origin.getByRole('button', { name: 'Buscar endereço com Geoapify' }));
    expect(await origin.findByText('Nenhum endereço encontrado. Confira o texto ou acrescente a cidade.')).toBeInTheDocument();
    world.answers['fn:ride-geocode'] = new Error('upstream_error');
    await user.type(origin.getByLabelText('Endereço, lugar ou ponto de encontro'), 'y');
    await user.click(origin.getByRole('button', { name: 'Buscar endereço com Geoapify' }));
    expect(await origin.findByText('A busca online está indisponível agora.')).toBeInTheDocument();
    await user.click(origin.getByRole('button', { name: 'Informar coordenadas' }));
    await user.type(origin.getByLabelText('Latitude'), '95');
    await user.type(origin.getByLabelText('Longitude'), '2,2945');
    await user.click(origin.getByRole('button', { name: 'Usar estas coordenadas' }));
    expect(origin.getByText('Confira a latitude (de -90 a 90) e a longitude (de -180 a 180).')).toBeInTheDocument();
    await user.clear(origin.getByLabelText('Latitude'));
    await user.type(origin.getByLabelText('Latitude'), '48,8584');
    await user.click(origin.getByRole('button', { name: 'Usar estas coordenadas' }));
    expect(origin.getByRole('button', { name: 'Trocar o ponto de embarque' })).toBeInTheDocument();
  });

  it('planeja o trajeto com dois pontos aproximados sem chave do provedor, mapa ou GPS', async () => {
    const user = userEvent.setup();
    world.answers['fn:ride-geocode'] = new AppError('provider_unavailable');
    const origin = { label: 'Avenida Paulista', context: 'Bela Vista, São Paulo', lat: -23.5614, lng: -46.6566, approximate: true } as const;
    const destination = { label: 'Estação Sé', context: 'Sé, São Paulo', lat: -23.5501, lng: -46.6335, approximate: true } as const;
    vi.mocked(searchLocalStreets).mockImplementation(async query => [query.includes('Paulista') ? origin : destination]);
    page();
    await screen.findByRole('group', { name: 'Embarque' });
    await user.type(within(group('Embarque')).getByRole('textbox'), 'Avenida Paulista, 1000{Enter}');
    expect(await screen.findByText(/Mostrando apenas resultados locais/)).toBeVisible();
    expect(screen.queryByText(/indisponível/)).toBeNull();
    await user.click(await screen.findByRole('button', { name: /^Avenida Paulista/ }));
    expectAccessibleScreen();
    await user.click(screen.getByRole('button', { name: 'Usar ponto aproximado' }));
    await user.type(within(group('Destino')).getByRole('textbox'), 'Estação Sé');
    await user.click(await screen.findByRole('button', { name: /^Estação Sé/ }));
    expect(called('ride_external_direct_options')).toHaveLength(0);
    await user.click(screen.getByRole('button', { name: 'Usar ponto aproximado' }));
    expect(await screen.findByRole('button', { name: 'Abrir no Uber' })).toBeVisible();
    expect(screen.getAllByText('Ponto aproximado')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Abrir mapa interativo' })).toBeVisible();
    expect(called('fn:ride-geocode')).toHaveLength(1);
    expect(called('ride_external_direct_handoff')).toHaveLength(0);
    expectAccessibleScreen();
  });

  it('inclui o provedor na operação inversa somente quando chamada explicitamente', async () => {
    const point = { lat: 48.8606, lng: 2.3376 };
    await reverseWorldPlace(point);
    expect(called('fn:ride-geocode')).toEqual([['fn:ride-geocode', { point, provider: 'geoapify' }]]);
  });

  it('deixa corrigir o campo ao voltar de outro ponto durante a revisão', async () => {
    const user = userEvent.setup();
    vi.mocked(searchLocalStreets).mockResolvedValue([
      { label: 'Rua Augusta', context: 'São Paulo', lat: -23.55, lng: -46.65, approximate: true },
    ]);
    page();
    await screen.findByRole('group', { name: 'Embarque' });
    const origin = within(group('Embarque')).getByRole('textbox');
    await user.type(origin, 'Rua Augusta');
    await user.click(await screen.findByRole('button', { name: /^Rua Augusta/ }));
    expect(screen.getByRole('button', { name: 'Usar ponto aproximado' })).toHaveFocus();
    await user.click(within(group('Destino')).getByRole('textbox'));
    await user.click(origin);
    expect(origin).toHaveFocus();
    await user.keyboard(', 100');
    expect(origin).toHaveValue('Rua Augusta, 100');
    expect(screen.queryByRole('button', { name: 'Usar ponto aproximado' })).toBeNull();
  });

  it('draws nothing of the direct entry where the server did not turn it on', async () => {
    world.answers.ride_dashboard = { ...dashboard, external_apps: false, external_direct: false };
    page();
    expect(await screen.findByText('Novas cotações estão indisponíveis neste ambiente.')).toBeVisible();
    expect(screen.queryByText('Trajeto de exemplo')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Pedir por outro aplicativo' })).not.toBeInTheDocument();
    expect(called('fn:ride-geocode')).toHaveLength(0);
  });
});
