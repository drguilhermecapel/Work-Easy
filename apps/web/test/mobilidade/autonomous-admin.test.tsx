import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import RideModeAutonomous from '../../pages/admin/RideModeAutonomous';
import { rideAutonomous, type AvRegistry, type AvTrip } from '../../services/rideAutonomous';

vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'admin' }, loading: false, isAuthenticated: true }),
}));
vi.mock('../../services/rideAutonomous', () => ({
  rideAutonomous: { registry: vi.fn(), rehearseEvent: vi.fn(), resolveSupport: vi.fn() },
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const trip = (over: Partial<AvTrip>): AvTrip => ({
  id: 'viagem-1',
  simulation: true,
  state: 'in_trip',
  expired: false,
  origin: 'Saúde',
  destination: 'Vila Mariana',
  pickup_at: '2090-01-10T12:00:00Z',
  fare_cents: 2500,
  charged: false,
  driver_on_board: false,
  confirm_by: '2090-01-10T12:10:00Z',
  confirmed_at: '2090-01-10T11:55:00Z',
  declined_at: null,
  declined_from: null,
  decline_reason: null,
  can_confirm: false,
  can_decline: false,
  partner: {
    name: 'Frota autônoma de ensaio',
    technology_partner: 'Parceiro de tecnologia de ensaio',
    contract_ref: 'ficticio-o17-e6c-contrato',
    insurance_ref: 'ficticio-o17-e6c-seguro',
    authorization_ref: 'ficticio-o17-e6c-autorizacao-local',
    support_channel: 'Central remota de ensaio (dados fictícios)',
  },
  zone: { name: 'Zona de ensaio', conditions: 'Sem chuva forte' },
  alternative: null,
  support: null,
  events: [],
  created_at: '2090-01-10T11:50:00Z',
  updated_at: '2090-01-10T11:50:00Z',
  ...over,
});
const registry = (trips: AvTrip[]): AvRegistry => ({ simulation: true, areas: ['Saúde', 'Vila Mariana'], partners: [], zones: [], trips });

describe('ensaio do veículo autônomo na operação', () => {
  beforeEach(() => vi.clearAllMocks());

  it('envia a parada segura de ensaio e repete a mesma chave numa nova tentativa', async () => {
    vi.mocked(rideAutonomous.registry).mockResolvedValue(registry([trip({ id: 'viagem-1' })]));
    vi.mocked(rideAutonomous.rehearseEvent)
      .mockRejectedValueOnce(new Error('rede'))
      .mockResolvedValueOnce(trip({ id: 'viagem-1', state: 'safe_stop' }));
    render(
      <MemoryRouter>
        <RideModeAutonomous />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/Ensaio com dados fictícios/)).toBeInTheDocument();
    const group = await screen.findByRole('group', { name: /Evento de ensaio do parceiro/ });
    fireEvent.click(within(group).getByRole('button', { name: 'Parada segura' }));
    await waitFor(() => expect(rideAutonomous.rehearseEvent).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(within(group).getByRole('button', { name: 'Parada segura' })).not.toBeDisabled());
    fireEvent.click(within(group).getByRole('button', { name: 'Parada segura' }));
    await waitFor(() => expect(rideAutonomous.rehearseEvent).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(rideAutonomous.rehearseEvent).mock.calls;
    expect(first[0]).toBe('viagem-1');
    expect(first[1]).toBe('safe_stop');
    expect(first[2]).toMatch(UUID);
    expect(second[2]).toBe(first[2]);
    expect(await screen.findByText(/Situação: Parada segura/)).toHaveAttribute('role', 'status');
  });

  it('lista o suporte remoto aberto e o encerra com o código escolhido', async () => {
    const stopped = trip({
      id: 'viagem-2',
      state: 'safe_stop',
      support: { opened_at: '2090-01-10T12:20:00Z', resolved_at: null, code: null, channel: 'Central remota de ensaio' },
    });
    vi.mocked(rideAutonomous.registry).mockResolvedValue(registry([stopped, trip({ id: 'viagem-3', state: 'completed' })]));
    vi.mocked(rideAutonomous.resolveSupport).mockResolvedValue(stopped);
    render(
      <MemoryRouter>
        <RideModeAutonomous />
      </MemoryRouter>,
    );
    expect(await screen.findByRole('heading', { name: 'Suporte remoto aberto (1)' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Viagens em andamento (0)' })).toBeInTheDocument();
    const group = screen.getByRole('group', { name: /Encerrar suporte remoto/ });
    fireEvent.click(within(group).getByRole('button', { name: 'Encerrar: atendido pela central remota' }));
    await waitFor(() => expect(rideAutonomous.resolveSupport).toHaveBeenCalledWith('viagem-2', 'assisted'));
    expect(screen.getByRole('group', { name: /Evento de ensaio do parceiro/ })).toBeInTheDocument();
  });
});
