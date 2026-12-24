import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RideAmendmentPanel } from '../../components/mobility/RideAmendmentPanel';
import { amendmentState, decideAmendment, proposeAmendment, type AmendmentState } from '../../services/rideAmendments';
import { listRideRouteCases } from '../../services/rideRoutes';
vi.mock('../../services/rideAmendments', () => ({ amendmentState: vi.fn(), decideAmendment: vi.fn(), proposeAmendment: vi.fn() }));
vi.mock('../../services/rideRoutes', () => ({ listRideRouteCases: vi.fn() }));
vi.mock('../../services/rideLocalMap', () => ({
  searchRidePlaces: async () => [],
  searchWorldPlaces: async () => [],
  listMyRidePlaces: vi.fn(),
  storeRidePlace: vi.fn(),
  forgetRidePlace: vi.fn(),
}));
vi.mock('../../components/mobility/RideCityMap', () => ({
  default: ({ onPick }: { onPick: (point: { lat: number; lng: number }) => void }) =>
    <button type="button" onClick={() => onPick({ lat: -23.619, lng: -46.636 })}>Confirmar ponto no mapa</button>,
}));
const at = '2026-11-27T15:00:00Z';
const state: AmendmentState = {
  can_propose: false, can_reschedule: false, status: 'accepted', origin_area: null, destination_area: null,
  anchor: null, current_cents: 1925,
  changes: [{ id: 'revision', status: 'pending', pickup_at: at, created_at: at, expires_at: at,
    previous_destination: null, is_current: false, consumed_variable_cents: 0, fare_cents: 2000, old_cents: 1925, driver_cents: null, may_decide: true, accepted_by_me: false,
    remaining_minutes: null, destination: null, stops: null }],
};
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(amendmentState).mockResolvedValue(state);
  vi.mocked(listRideRouteCases).mockResolvedValue([]);
});
describe('alterações no trecho contratado', () => {
  it('avisa o pagador fora do painel e exige aceite expresso do novo total', async () => {
    const user = userEvent.setup();
    vi.mocked(decideAmendment).mockResolvedValue({ status: 'pending' });
    render(<RideAmendmentPanel legId="leg" legStatus="accepted" onChanged={vi.fn()} />);
    expect(await screen.findByText('Uma revisão do trajeto aguarda sua decisão.')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Alterações do trecho' }));
    expect(await screen.findByText(/Novo total e limite/)).toHaveTextContent(/20,00/);
    expect(screen.queryByText(/Ordem das paradas/)).not.toBeInTheDocument();
    expect(decideAmendment).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Aceitar nova rota e condições' }));
    expect(decideAmendment).toHaveBeenCalledWith('revision', true);
    expect(await screen.findByText(/Aguardando os demais participantes/)).toBeVisible();
  });
  it('permite ao motorista recusar as condições propostas', async () => {
    const user = userEvent.setup();
    vi.mocked(decideAmendment).mockResolvedValue({ status: 'declined' });
    vi.mocked(amendmentState).mockResolvedValue({
      ...state, changes: [{ ...state.changes[0], fare_cents: null, old_cents: null, driver_cents: 1660,
        destination: 'Destino do trecho', stops: ['Parada um', 'Parada dois'] }],
    });
    render(<RideAmendmentPanel legId="leg" legStatus="accepted" onChanged={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Alterações do trecho' }));
    expect(await screen.findByText(/Parada um → Parada dois/)).toBeVisible();
    expect(screen.getByText(/Repasse proposto/)).toHaveTextContent(/16,60/);
    await user.click(screen.getByRole('button', { name: 'Recusar revisão' }));
    expect(decideAmendment).toHaveBeenCalledWith('revision', false);
    expect(await screen.findByText(/última rota aceita continua vigente/)).toBeVisible();
  });
  it('aguarda a revisão atualizada após reconectar antes de aceitar novas condições', async () => {
    const user = userEvent.setup();
    const connection = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
    vi.mocked(decideAmendment).mockResolvedValue({ status: 'applied' });
    try {
      render(<RideAmendmentPanel legId="leg" legStatus="accepted" onChanged={vi.fn()} />);
      await user.click(screen.getByRole('button', { name: 'Alterações do trecho' }));
      const accept = 'Aceitar nova rota e condições';
      expect(await screen.findByRole('button', { name: accept })).toBeEnabled();
      expect(screen.getByText(/Novo total e limite/)).toHaveTextContent(/20,00/);

      connection.mockReturnValue(false);
      fireEvent(window, new Event('offline'));
      expect(screen.queryByRole('button', { name: accept })).not.toBeInTheDocument();
      expect(screen.getByRole('status')).toHaveTextContent('Sem conexão');

      vi.mocked(amendmentState).mockRejectedValue(new Error('Failed to fetch'));
      connection.mockReturnValue(true);
      fireEvent(window, new Event('online'));
      await screen.findByRole('alert');
      expect(screen.queryByRole('button', { name: accept })).not.toBeInTheDocument();
      expect(decideAmendment).not.toHaveBeenCalled();

      vi.mocked(amendmentState).mockResolvedValue({ ...state, changes: [
        { ...state.changes[0], id: 'revision-new', fare_cents: 2500, destination: 'Destino atualizado' },
      ] });
      await user.click(screen.getByRole('button', { name: 'Atualizar alterações' }));
      expect(await screen.findByText('Destino proposto · Destino atualizado')).toBeVisible();
      expect(screen.getByText(/Novo total e limite/)).toHaveTextContent(/25,00/);
      await user.click(screen.getByRole('button', { name: accept }));
      expect(decideAmendment).toHaveBeenCalledExactlyOnceWith('revision-new', true);
    } finally {
      connection.mockRestore();
    }
  });
  it('mantém o percurso vigente quando o ponto a bordo perdeu validade', async () => {
    const user = userEvent.setup();
    vi.mocked(amendmentState).mockResolvedValue({ ...state, can_propose: true, status: 'boarded', changes: [] });
    render(<RideAmendmentPanel legId="leg" legStatus="boarded" onChanged={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Alterações do trecho' }));
    expect(await screen.findByText(/Consulte o plantão/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Cotar revisão do trecho' })).not.toBeInTheDocument();
  });
  it('mantém o mapa na parada movida e envia os pontos na ordem escolhida', async () => {
    const user = userEvent.setup();
    vi.mocked(amendmentState).mockResolvedValue({
      ...state,
      can_propose: true,
      changes: [],
      origin_area: 'Saúde',
      destination_area: 'Jabaquara',
      anchor: { label: 'Embarque', lat: -23.6, lng: -46.63 },
    });
    vi.mocked(proposeAmendment).mockResolvedValue({ id: 'revision', status: 'pending' });
    render(<RideAmendmentPanel legId="leg" legStatus="accepted" areas={['Saúde', 'Jabaquara']} onChanged={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'Alterações do trecho' }));
    await user.click(await screen.findByRole('button', { name: 'Adicionar parada' }));
    await user.click(screen.getByRole('button', { name: 'Adicionar parada' }));

    const group = (name: string) => within(screen.getByRole('group', { name }));
    const fillPoint = (groupName: string, label: string, latitude: string, longitude: string) => {
      const fields = group(groupName);
      // Typed coordinates are the fallback path, behind their own disclosure
      if (!fields.queryByLabelText('Latitude')) fireEvent.click(fields.getByRole('button', { name: 'Informar coordenadas' }));
      fireEvent.change(fields.getByLabelText('Endereço ou ponto de encontro'), { target: { value: label } });
      fireEvent.change(fields.getByLabelText('Latitude'), { target: { value: latitude } });
      fireEvent.change(fields.getByLabelText('Longitude'), { target: { value: longitude } });
    };
    fillPoint('Parada 1', 'Farmácia', '-23.612', '-46.632');
    await user.click(group('Parada 2').getByRole('button', { name: 'Ajustar pino no mapa' }));
    await user.click(screen.getByRole('button', { name: 'Mover parada 2 para cima' }));

    await user.click(await group('Parada 1').findByRole('button', { name: 'Confirmar ponto no mapa' }));
    expect(group('Parada 2').queryByRole('button', { name: 'Confirmar ponto no mapa' })).not.toBeInTheDocument();
    expect(group('Parada 2').getByLabelText('Latitude')).toHaveValue(-23.612);
    fillPoint('Novo destino', 'Estação', '-23.646', '-46.641');
    await user.click(screen.getByRole('button', { name: 'Cotar revisão do trecho' }));
    expect(proposeAmendment).toHaveBeenCalledWith(expect.objectContaining({
      stops: [
        { label: 'Parada 1', lat: -23.619, lng: -46.636 },
        { label: 'Farmácia', lat: -23.612, lng: -46.632 },
      ],
    }), undefined);
  });
});
