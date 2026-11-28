import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AutonomousPanel from '../../components/mobility/modes/AutonomousPanel';
import { rideAutonomous, type AvTrip, type AvZone } from '../../services/rideAutonomous';

vi.mock('../../lib/supabase', () => ({ backendEnabled: true, supabase: null }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'passageira' }, loading: false, isAuthenticated: true }),
}));
vi.mock('../../services/rideAutonomous', () => ({
  rideAutonomous: {
    zones: vi.fn(),
    request: vi.fn(),
    confirm: vi.fn(),
    decline: vi.fn(),
    trip: vi.fn(),
    mine: vi.fn(),
    registry: vi.fn(),
    savePartner: vi.fn(),
    saveZone: vi.fn(),
    rehearseEvent: vi.fn(),
    resolveSupport: vi.fn(),
  },
}));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const refusal = (code: string) => ({ code: 'P0001', message: code });
const zone: AvZone = {
  id: 'zona-1',
  partner_id: 'parceiro-1',
  partner_name: 'Frota autônoma de ensaio',
  name: 'Zona de ensaio',
  areas: ['Saúde', 'Vila Mariana'],
  open_from: '06:00',
  open_until: '22:00',
  conditions: 'Sem chuva forte e sem bloqueio de via (dados fictícios).',
  paused_reason: null,
  fare_cents: 2500,
  enabled: true,
  support_channel: 'Central remota de ensaio (dados fictícios)',
};
const trip = (over: Partial<AvTrip> = {}): AvTrip => ({
  id: 'viagem-1',
  simulation: true,
  state: 'awaiting_confirmation',
  expired: false,
  origin: 'Saúde',
  destination: 'Vila Mariana',
  pickup_at: '2090-01-10T12:00:00Z',
  fare_cents: 2500,
  charged: false,
  driver_on_board: false,
  confirm_by: '2090-01-10T12:10:00Z',
  confirmed_at: null,
  declined_at: null,
  declined_from: null,
  decline_reason: null,
  can_confirm: true,
  can_decline: true,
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
const open = (ui: ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);
const trips = () => within(screen.getByRole('heading', { name: 'Minhas viagens autônomas' }).parentElement!);

async function ask(origin: string, destination: string) {
  fireEvent.change(await screen.findByLabelText('Origem'), { target: { value: origin } });
  fireEvent.change(screen.getByLabelText('Destino'), { target: { value: destination } });
  fireEvent.click(screen.getByRole('button', { name: 'Consultar veículo autônomo' }));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(rideAutonomous.zones).mockResolvedValue({ simulation: true, available: true, zones: [zone] });
  vi.mocked(rideAutonomous.mine).mockResolvedValue([]);
});

describe('veículo autônomo de parceiro (ensaio)', () => {
  it('mostra zona, horário e condições, e diz que é ensaio sem motorista', async () => {
    open(<AutonomousPanel standalone />);
    expect(await screen.findByText(/Ensaio com dados fictícios/)).toBeVisible();
    expect(screen.getByRole('heading', { name: /Zona de ensaio · Frota autônoma de ensaio/ })).toBeVisible();
    expect(screen.getByText('Áreas: Saúde, Vila Mariana')).toBeVisible();
    expect(screen.getByText(/Horário: 06:00–22:00 \(São Paulo\)/)).toBeVisible();
    expect(screen.getByText(/Condições: Sem chuva forte/)).toBeVisible();
    expect(screen.getByText(/sem motorista a bordo, só dentro da zona e do horário autorizados/)).toBeVisible();
  });

  it('pede a viagem com a chave de idempotência e reaproveita a chave ao tentar de novo', async () => {
    vi.mocked(rideAutonomous.request).mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce(trip());
    open(<AutonomousPanel />);
    await ask('Saúde', 'Vila Mariana');
    await waitFor(() => expect(rideAutonomous.request).toHaveBeenCalledTimes(1));
    const [origin, destination, at, key] = vi.mocked(rideAutonomous.request).mock.calls[0];
    expect([origin, destination, at]).toEqual(['Saúde', 'Vila Mariana', null]);
    expect(key).toMatch(UUID);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Consultar veículo autônomo' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Consultar veículo autônomo' }));
    await waitFor(() => expect(rideAutonomous.request).toHaveBeenCalledTimes(2));
    expect(vi.mocked(rideAutonomous.request).mock.calls[1][3]).toBe(key);
    expect(await screen.findByText(/Pedido registrado \(ensaio\)/)).toBeVisible();
  });

  it('não envia dois pedidos com clique duplo', async () => {
    let finish: (t: AvTrip) => void = () => undefined;
    vi.mocked(rideAutonomous.request).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    open(<AutonomousPanel />);
    await ask('Saúde', 'Vila Mariana');
    fireEvent.click(screen.getByRole('button', { name: /Enviando|Consultar veículo autônomo/ }));
    await waitFor(() => expect(rideAutonomous.request).toHaveBeenCalledTimes(1));
    finish(trip());
    await screen.findByText(/Pedido registrado/);
    expect(rideAutonomous.request).toHaveBeenCalledTimes(1);
  });

  it('explica a recusa por limite da zona e oferece motorista', async () => {
    vi.mocked(rideAutonomous.request).mockRejectedValue(refusal('ride_av_outside_zone'));
    open(<AutonomousPanel />);
    await ask('Saúde', 'Vila Mariana');
    expect(await screen.findByRole('alert')).toHaveTextContent('Origem ou destino fora da zona autorizada do parceiro.');
  });

  it('explica a recusa por horário da zona', async () => {
    vi.mocked(rideAutonomous.request).mockRejectedValue(refusal('ride_av_outside_hours'));
    open(<AutonomousPanel />);
    await ask('Saúde', 'Vila Mariana');
    expect(await screen.findByRole('alert')).toHaveTextContent('Fora do horário autorizado da zona.');
  });

  it('valida origem e destino antes de enviar', async () => {
    open(<AutonomousPanel />);
    await ask('Saúde', 'Saúde');
    expect(await screen.findByRole('alert')).toHaveTextContent('Escolha origem e destino diferentes.');
    expect(rideAutonomous.request).not.toHaveBeenCalled();
  });

  it('só confirma depois do aceite explícito de viagem sem motorista', async () => {
    vi.mocked(rideAutonomous.mine).mockResolvedValue([trip()]);
    vi.mocked(rideAutonomous.confirm).mockResolvedValue(trip({ state: 'confirmed', can_confirm: false }));
    open(<AutonomousPanel />);
    const button = await trips().findByRole('button', { name: 'Confirmar viagem autônoma' });
    expect(button).toBeDisabled();
    expect(trips().getByText(/seguro ficticio-o17-e6c-seguro · autorização local ficticio-o17-e6c-autorizacao-local/)).toBeVisible();
    fireEvent.click(trips().getByLabelText(/Entendo que o veículo não tem motorista a bordo/));
    fireEvent.click(button);
    await waitFor(() => expect(rideAutonomous.confirm).toHaveBeenCalledWith('viagem-1', true, expect.stringMatching(UUID)));
    expect(await screen.findByText(/Viagem confirmada \(ensaio\)/)).toBeVisible();
  });

  it('recusa do passageiro: prefere motorista e recebe a alternativa', async () => {
    const declined = trip({
      state: 'declined',
      can_confirm: false,
      can_decline: false,
      declined_from: 'awaiting_confirmation',
      alternative: { kind: 'driver', origin: 'Saúde', destination: 'Vila Mariana', pickup_at: '2090-01-10T12:00:00Z', available: true },
    });
    vi.mocked(rideAutonomous.mine).mockResolvedValueOnce([trip()]).mockResolvedValue([declined]);
    vi.mocked(rideAutonomous.decline).mockResolvedValue(declined);
    const onAlternative = vi.fn();
    open(<AutonomousPanel onAlternative={onAlternative} />);
    fireEvent.click(await trips().findByRole('button', { name: 'Prefiro motorista' }));
    await waitFor(() => expect(rideAutonomous.decline).toHaveBeenCalledWith('viagem-1', 'Prefiro motorista', expect.stringMatching(UUID)));
    expect(await screen.findByText(/Viagem autônoma recusada/)).toBeVisible();
    fireEvent.click(await trips().findByRole('button', { name: 'Pedir corrida com motorista' }));
    expect(onAlternative).toHaveBeenCalledWith('Saúde', 'Vila Mariana');
    expect(trips().getByText('Situação: Recusada por você · embarque', { exact: false })).toBeVisible();
  });

  it('interrupção segura: avisa o suporte remoto e permite sair e pedir motorista', async () => {
    const stopped = trip({
      state: 'safe_stop',
      can_confirm: false,
      confirmed_at: '2090-01-10T11:52:00Z',
      support: { opened_at: '2090-01-10T12:20:00Z', resolved_at: null, code: null, channel: 'Central remota de ensaio (dados fictícios)' },
      alternative: { kind: 'driver', origin: 'Saúde', destination: 'Vila Mariana', pickup_at: '2090-01-10T12:20:00Z', available: true },
      events: [
        { kind: 'accepted', occurred_at: '2090-01-10T11:53:00Z', note: null },
        { kind: 'in_trip', occurred_at: '2090-01-10T12:05:00Z', note: null },
        { kind: 'safe_stop', occurred_at: '2090-01-10T12:20:00Z', note: 'Obstáculo na via (ensaio)' },
      ],
    });
    vi.mocked(rideAutonomous.mine).mockResolvedValue([stopped]);
    vi.mocked(rideAutonomous.decline).mockRejectedValueOnce(new Error('rede')).mockResolvedValueOnce(trip({ state: 'declined' }));
    open(<AutonomousPanel />);
    expect(await trips().findByText(/caso de suporte humano remoto foi aberto para a operação/)).toHaveAttribute('role', 'status');
    expect(trips().getByText(/Suporte remoto: Central remota de ensaio \(dados fictícios\) · em atendimento/)).toBeVisible();
    const events = trips().getByRole('list', { name: 'Eventos do parceiro' });
    expect(within(events).getAllByRole('listitem')).toHaveLength(3);
    expect(within(events).getByText(/Parada segura .* Obstáculo na via/)).toBeVisible();
    fireEvent.click(trips().getByRole('button', { name: 'Sair e pedir motorista' }));
    await waitFor(() => expect(rideAutonomous.decline).toHaveBeenCalledTimes(1));
    const key = vi.mocked(rideAutonomous.decline).mock.calls[0][2];
    expect(vi.mocked(rideAutonomous.decline).mock.calls[0][1]).toBe('Saída na parada segura');
    await waitFor(() => expect(trips().getByRole('button', { name: 'Sair e pedir motorista' })).toBeEnabled());
    fireEvent.click(trips().getByRole('button', { name: 'Sair e pedir motorista' }));
    await waitFor(() => expect(rideAutonomous.decline).toHaveBeenCalledTimes(2));
    expect(vi.mocked(rideAutonomous.decline).mock.calls[1][2]).toBe(key);
    expect(trips().getByRole('link', { name: 'Pedir corrida com motorista' })).toHaveAttribute('href', '/corridas');
  });

  it('recuperação assistida: mostra a etapa e o atendimento encerrado', async () => {
    vi.mocked(rideAutonomous.mine).mockResolvedValue([
      trip({
        state: 'completed',
        can_confirm: false,
        can_decline: false,
        support: { opened_at: '2090-01-10T12:20:00Z', resolved_at: '2090-01-10T12:40:00Z', code: 'assisted', channel: 'Central remota' },
        events: [
          { kind: 'safe_stop', occurred_at: '2090-01-10T12:20:00Z', note: null },
          { kind: 'assisted_recovery', occurred_at: '2090-01-10T12:25:00Z', note: null },
          { kind: 'completed', occurred_at: '2090-01-10T12:45:00Z', note: null },
        ],
      }),
    ]);
    open(<AutonomousPanel />);
    expect(await trips().findByText(/Situação: Concluída/)).toBeVisible();
    expect(trips().getByText(/Recuperação assistida/)).toBeVisible();
    expect(trips().getByText(/encerrado, atendido pela central remota/)).toBeVisible();
    expect(trips().queryByRole('button', { name: /pedir motorista/i })).not.toBeInTheDocument();
  });

  it('ao vivo o veículo autônomo aparece indisponível e sem faixa de ensaio', async () => {
    vi.mocked(rideAutonomous.zones).mockResolvedValue({ simulation: false, available: false, zones: [] });
    open(<AutonomousPanel />);
    expect(await screen.findByText('O veículo autônomo não está disponível neste ambiente.')).toBeVisible();
    expect(screen.queryByText(/Ensaio com dados fictícios/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Consultar veículo autônomo' })).not.toBeInTheDocument();
  });
});
