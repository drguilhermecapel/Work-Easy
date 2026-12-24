import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { expectAccessibleScreen } from '../a11y/contract';
import { holdRideDraft, readRideDraft, releaseRideDraft, type RideDraft } from '../../lib/rideDraft';
import { AppError } from '../../lib/errors';
import { searchLocalStreets } from '../../lib/rideStreetIndex';
import { reverseWorldPlace } from '../../services/rideLocalMap';

// The choice of the two points on the current ride page: addresses come from this app's own server
// (ride-geocode) or from the street index of the device, and nothing is searched until it is asked for.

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
vi.mock('../../components/mobility/RideCityMap', () => {
  const Map = ({ label }: { label?: string }) => <figure aria-label={label ?? 'Mapa'} />;
  return { default: Map };
});

const { default: DirectRideRequest } = await import('../../components/mobility/DirectRideRequest');

const paris = { label: 'Tour Eiffel', context: 'Paris, France', lat: 48.8584, lng: 2.2945, osm_type: 'relation', osm_id: 7, area: null };
const louvre = { label: 'Musée du Louvre', context: 'Paris, France', lat: 48.8606, lng: 2.3376, osm_type: 'way', osm_id: 9, area: null };
const geocode = ({ q }: { q?: string }) => ({ places: /louvre/i.test(q ?? '') ? [louvre] : /eiffel/i.test(q ?? '') ? [paris] : [] });
const called = (name: string) => world.calls.filter(([call]) => call === name);
const plan = vi.fn();
const page = (initial?: RideDraft) => render(<MemoryRouter><DirectRideRequest initial={initial} onPlan={plan} /></MemoryRouter>);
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
  plan.mockReset();
  world.answers = {
    'fn:ride-geocode': geocode,
  };
});

describe('escolha dos dois pontos', () => {
  it('recupera os pontos ao entrar uma única vez, sem enviar a busca automaticamente', async () => {
    const path = holdRideDraft({
      origin: paris, destination: null, text: { origin: '', destination: 'Louvre' }, active: 'destination', instruction: '',
    });
    page(readRideDraft(path.split('=')[1]));
    releaseRideDraft(path.split('=')[1]);
    await screen.findByRole('group', { name: 'Embarque' });
    expect(within(group('Embarque')).getByText('Tour Eiffel')).toBeVisible();
    expect(within(group('Destino')).getByRole('textbox')).toHaveValue('Louvre');
    expect(readRideDraft(path.split('=')[1])).toBeUndefined();
    expect(called('fn:ride-geocode')).toHaveLength(0);
  });

  it('refuses the same point at both ends and lets the person change one', async () => {
    const user = userEvent.setup();
    page();
    await screen.findByRole('group', { name: 'Embarque' });
    await pick(user, 'Embarque', 'tour eiffel', 'Tour Eiffel');
    await pick(user, 'Destino', 'tour eiffel', 'Tour Eiffel');
    expect(screen.getByRole('alert')).toHaveTextContent('O embarque e o destino são o mesmo ponto. Troque um deles.');
    expect(screen.queryByRole('button', { name: /Verificar trajeto/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Trocar o ponto de destino' }));
    expect(within(group('Destino')).getByLabelText('Endereço, lugar ou ponto de encontro')).toHaveFocus();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says when nothing is found, when the search is down, and takes typed coordinates instead', async () => {
    const user = userEvent.setup();
    page();
    await screen.findByRole('group', { name: 'Embarque' });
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
    await user.click(screen.getByRole('button', { name: 'Usar ponto aproximado' }));
    expect(await screen.findByRole('button', { name: /Verificar trajeto na WorkEasy/ })).toBeVisible();
    expect(screen.getAllByText('Ponto aproximado')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Abrir mapa interativo' })).toBeVisible();
    expect(called('fn:ride-geocode')).toHaveLength(1);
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

});
