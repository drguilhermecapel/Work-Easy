import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { rideScreenState } from '../../pages/mobilidade/rideScreenState';
import { driveView, driverLegs } from '../../pages/motorista/driveState';
import { arrivingLeg, boardedLeg, searchingLeg, unansweredLeg } from '../../services/rideSearch';
import * as driving from '../motorista/fixtures';

// The server names who travels and who drives only to that person and to the operation. For anybody else the two ids are
// null, and a trip without an id is never taken for a trip of the person who looks at it.

const world = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  calls: [] as [name: string, args: Record<string, unknown> | undefined][],
}));
vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', loading: false, isAuthenticated: true, authUser: { id: 'pessoa' } }),
}));
vi.mock('../../lib/useRidesShown', () => ({
  useRidesShown: () => ({ shown: true, loading: false }),
  useRideSurface: () => ({ shown: true, loading: false }),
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

const { default: PassengerArea } = await import('../../pages/mobilidade/PassengerArea');

const called = (name: string) => world.calls.filter(([call]) => call === name).map(([, args]) => args);
const leg = {
  id: 'trecho', seq: 1, origin: 'Saúde', destination: 'Jabaquara', payer: 'passenger', pickup_at: '2090-12-01T15:00:00Z', status: 'arriving',
  driver_id: null, can_cancel: true, fare_cents: 3000, fee_cents: null, driver_cents: null, extras_cents: 0, limit_cents: 3000,
};
const trip = (passenger: string | null, over: object = {}) => ({
  id: 'viagem', passenger_id: passenger, in_my_journeys: true, kind: 'standalone', status: 'requested', scheduled_at: null, booking_id: null, legs: [{ ...leg, ...over }],
});
const board = (rides: unknown[]) => ({
  enabled: true, quote_enabled: true, dispatch_enabled: true, simulation: true, areas: ['Saúde', 'Jabaquara'], extra_options: [], driver: null, rides, quotes: [], reviews: [], offers: [],
});
const open = (rides: unknown[]) => {
  world.answers.ride_dashboard = board(rides);
  render(<MemoryRouter initialEntries={['/corridas']}><PassengerArea id={null} userId="pessoa" /></MemoryRouter>);
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  world.calls = [];
  world.answers = {
    ride_my_accounts: [],
    ride_my_companions: { companions: [], mandates: [], invites: [] },
    ride_my_rider_invites: [],
    ride_route_cases: [],
    ride_passenger_updates: { external_available: false, forward: false, items: [] },
    ride_amendment_state: { status: 'arriving', can_propose: false, can_reschedule: false, anchor: null, origin_area: null, destination_area: null, current_cents: null, changes: [] },
  };
});

describe('de quem é a viagem, quando o servidor não diz quem são os outros', () => {
  const find = { requested: searchingLeg, arriving: arrivingLeg, boarded: boardedLeg, cancelled: unansweredLeg };

  it.each(Object.entries(find))('em %s, só a viagem com o id da pessoa é dela', (status, ofPerson) => {
    const rides = (passenger: string | null) => [trip(passenger, { status, dispatch_state: 'no_driver' })] as never;
    expect(ofPerson(rides('pessoa'), 'pessoa')?.id).toBe('trecho');
    expect(ofPerson(rides(null), 'pessoa')).toBeNull();
  });

  it('a tela única não segue a viagem que a pessoa só paga', () => {
    const state = (passenger: string | null, status: string) =>
      rideScreenState({ guest: false, offlineDemo: false, userId: 'pessoa', dashboard: board([trip(passenger, { status })]) as never });
    expect(['requested', 'arriving', 'boarded'].map(status => state('pessoa', status))).toEqual(['buscando', 'a_caminho', 'em_viagem']);
    expect(['requested', 'arriving', 'boarded'].map(status => state(null, status))).toEqual(['com_rede', 'com_rede', 'com_rede']);
  });

  it('o modo motorista só mostra a viagem com o id de quem dirige', () => {
    const own = driving.ride(driving.leg('arriving'));
    const other = driving.ride(driving.leg('boarded', { id: 'leg-2', driver_id: null }));
    const dashboard = driving.panel({ rides: [other, own] }, { online: true });
    expect(driverLegs(dashboard, driving.ME).map(item => item.id)).toEqual(['leg-1']);
    const view = { userId: driving.ME, now: driving.NOW, today: '2030-05-01' };
    expect(driveView({ ...view, dashboard })).toMatchObject({ state: 'a_caminho', leg: { id: 'leg-1' } });
    expect(driveView({ ...view, dashboard: { ...dashboard, rides: [other] } }).state).toBe('online');
  });
});

describe('página de corridas', () => {
  it('quem paga a viagem de outra pessoa pode cancelar até o embarque, e não a vê como sua', async () => {
    open([trip(null)]);
    expect(await screen.findByRole('button', { name: 'Cancelar trecho' })).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Viagem atual' })).toBeNull();
    expect(called('ride_navigation_data')).toEqual([]);
    expect(screen.queryByRole('region', { name: 'Segurança deste trecho' })).toBeNull();
  });

  it('com o passageiro a bordo, a página não oferece cancelar a quem só paga', async () => {
    open([trip(null, { status: 'boarded', can_cancel: false })]);
    expect(await screen.findByRole('heading', { name: 'Corrida avulsa' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Cancelar trecho' })).toBeNull();
  });

  it('quem viaja continua vendo quem dirige, sem o id do motorista', async () => {
    world.answers.ride_trip_driver_identity = { name: 'Ana Exemplo', number: '123', model: 'Sedã', plate: 'AAA0A00', photos: {} };
    open([trip('pessoa', { can_view_driver_identity: true })]);
    const driver = await screen.findByRole('region', { name: 'Identificação do motorista' });
    expect(within(driver).getByRole('heading', { name: 'Ana Exemplo' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Viagem atual' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'Segurança deste trecho' })).toBeVisible();
    await waitFor(() => expect(called('ride_trip_driver_identity')).toEqual([{ p_leg: 'trecho' }]));
  });
});
