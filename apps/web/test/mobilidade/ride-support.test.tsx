import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { RideHelp, RideSupportQueue } from '../../components/mobility/RideSupport';
import { openRideHelp } from '../../services/rideAftercare';
import {
  claimSupportRequest,
  getSupportContact,
  listSupportQueue,
  reconcileModalityErasure,
  resolveSupportRequest,
  type RideSupportContact,
  type SupportQueueItem,
} from '../../services/rideSupport';

vi.mock('../../services/rideSupport', async (original) => ({
  ...(await original<typeof import('../../services/rideSupport')>()),
  claimSupportRequest: vi.fn(),
  resolveSupportRequest: vi.fn(),
  listSupportQueue: vi.fn(),
  reconcileModalityErasure: vi.fn(),
  getSupportContact: vi.fn(),
}));
vi.mock('../../services/rideAftercare', () => ({ openRideHelp: vi.fn() }));

const baseItem: SupportQueueItem = {
  protocol: 'protocolo-123',
  leg: 'trecho-456',
  trip: null,
  kind: 'ride_help',
  reason: 'payment',
  environment: 'simulation',
  created_at: '2026-11-27T13:00:00Z',
  claimed_by: null,
  claimed_by_me: false,
  can_claim: true,
  can_resolve: false,
  resolved_at: null,
  code: null,
};
const contact: RideSupportContact = {
  environment: 'live',
  team: 'Coordenação de transporte',
  channel: 'email',
  address: 'equipe@workeasy.example',
  from: '2026-11-27T12:00:00Z',
  until: '2026-11-27T18:00:00Z',
  on_duty: true,
  requests: [],
};
beforeEach(() => vi.resetAllMocks());

describe('atendimento da rede de transporte', () => {
  it('mostra o canal profissional, o horário de São Paulo e o protocolo da pessoa', async () => {
    vi.mocked(getSupportContact).mockResolvedValue({
      ...contact,
      requests: [{ ...baseItem, resolved_at: '2026-11-27T15:00:00Z', code: 'rebooked' }],
    });
    render(<RideHelp legId="trecho-456" />);
    fireEvent.click(screen.getByRole('button', { name: 'Pedir ajuda com o trecho' }));
    expect(await screen.findByRole('link', { name: 'equipe@workeasy.example' })).toHaveAttribute('href', 'mailto:equipe@workeasy.example');
    expect(screen.getByText(/27\/11\/2026 09:00 a 27\/11\/2026 15:00/)).toBeInTheDocument();
    expect(screen.getByText(/protocolo-123 · Pagamento.*Reagendamento combinado/)).toBeInTheDocument();
    expect(getSupportContact).toHaveBeenCalledWith('trecho-456');
  });

  it('distingue ensaio de canal ao vivo e continua aceitando protocolo sem plantão configurado', async () => {
    vi.mocked(getSupportContact)
      .mockResolvedValueOnce({ ...contact, environment: 'simulation' })
      .mockResolvedValue({ ...contact, from: null, until: null, on_duty: false, channel: null, address: null });
    vi.mocked(openRideHelp).mockResolvedValue('protocolo-2');
    render(<RideHelp legId="trecho-456" />);
    fireEvent.click(screen.getByRole('button', { name: 'Pedir ajuda com o trecho' }));
    expect(await screen.findByText(/Plantão simulado/)).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar plantão e protocolos' }));
    expect(await screen.findByText(/Sem plantão ativo/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pedido de ajuda' }));
    expect(await screen.findByText(/Pedido registrado. Protocolo protocolo-2/)).toBeInTheDocument();
    expect(openRideHelp).toHaveBeenCalledWith('trecho-456', 'safety');
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('assume uma ocorrência e exige resultado explícito para encerrá-la, respeitando o retorno do servidor', async () => {
    const active = { ...baseItem, claimed_by: 'admin-1', claimed_by_me: true, can_claim: false, can_resolve: true };
    vi.mocked(listSupportQueue)
      .mockResolvedValueOnce([baseItem])
      .mockResolvedValueOnce([active])
      .mockResolvedValue([{ ...active, can_resolve: false, resolved_at: '2026-11-27T14:30:00Z', code: 'cost_reviewed' }]);
    vi.mocked(claimSupportRequest).mockResolvedValue(baseItem.protocol);
    vi.mocked(resolveSupportRequest).mockResolvedValue(baseItem.protocol);
    render(<RideSupportQueue />);
    expect(await screen.findByText('Pedido de ajuda · Ensaio')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Encerrar atendimento' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Assumir atendimento' }));
    expect(await screen.findByText('Atribuído a você')).toBeInTheDocument();
    expect(claimSupportRequest).toHaveBeenCalledExactlyOnceWith(baseItem.protocol);
    expect(screen.getByRole('button', { name: 'Encerrar atendimento' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Resultado do atendimento'), { target: { value: 'cost_reviewed' } });
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar atendimento' }));
    expect(await screen.findByText(/Encerrado em.*Custo revisado/)).toBeInTheDocument();
    expect(resolveSupportRequest).toHaveBeenCalledExactlyOnceWith(baseItem.protocol, 'cost_reviewed');
    expect(screen.queryByRole('button', { name: 'Encerrar atendimento' })).not.toBeInTheDocument();
  });

  it('reconcilia após resposta perdida e obedece à atribuição de outro plantonista', async () => {
    vi.mocked(listSupportQueue)
      .mockResolvedValueOnce([baseItem])
      .mockResolvedValue([{ ...baseItem, claimed_by: 'outro', can_claim: false }]);
    vi.mocked(claimSupportRequest).mockRejectedValue(new Error('timeout'));
    render(<RideSupportQueue />);
    fireEvent.click(await screen.findByRole('button', { name: 'Assumir atendimento' }));
    expect(await screen.findByText('Atribuído a outro operador')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Assumir atendimento' })).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Encerrar atendimento' })).not.toBeInTheDocument();
    expect(resolveSupportRequest).not.toHaveBeenCalled();
  });

  it('mostra a parada segura do veículo autônomo na fila geral e encerra só com resultado de suporte remoto', async () => {
    const stop: SupportQueueItem = {
      ...baseItem,
      protocol: 'protocolo-av',
      leg: null,
      trip: 'viagem-av-1',
      kind: 'ride_av_remote_support',
      reason: 'safe_stop',
      claimed_by: 'admin-1',
      claimed_by_me: true,
      can_claim: false,
      can_resolve: true,
    };
    vi.mocked(listSupportQueue)
      .mockResolvedValueOnce([stop])
      .mockResolvedValue([{ ...stop, can_resolve: false, resolved_at: '2026-11-27T14:30:00Z', code: 'assisted' }]);
    vi.mocked(resolveSupportRequest).mockResolvedValue(stop.protocol);
    render(<RideSupportQueue />);
    expect(await screen.findByText('Parada segura do veículo autônomo · suporte remoto · Ensaio')).toBeInTheDocument();
    expect(screen.getByText(/Protocolo protocolo-av · Viagem viagem-av-1/)).toBeInTheDocument();
    expect(screen.queryByText(/Trecho/)).not.toBeInTheDocument();
    expect(screen.getByText(/· Parada segura/)).toBeInTheDocument();
    const options = Array.from(screen.getByLabelText('Resultado do atendimento').querySelectorAll('option')).map((o) => o.getAttribute('value'));
    expect(options).toEqual(['', 'assisted', 'rebooked', 'escalated']);
    fireEvent.change(screen.getByLabelText('Resultado do atendimento'), { target: { value: 'assisted' } });
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar atendimento' }));
    expect(await screen.findByText(/Encerrado em.*Orientação prestada/)).toBeInTheDocument();
    expect(resolveSupportRequest).toHaveBeenCalledExactlyOnceWith('protocolo-av', 'assisted');
  });

  it('encaminha a obrigação da locadora e confere a exclusão sem oferecer encerramento manual', async () => {
    const pending: SupportQueueItem = {
      ...baseItem, leg: null, kind: 'ride_modality_deletion_review', reason: null,
      claimed_by_me: true, claimed_by: 'admin-1', can_claim: false, can_reconcile: true,
      // The UI also refuses a generic close if a stale response advertised one.
      can_resolve: true,
      erasure: { modality: 'rental', record_id: 'reserva-123', state: 'returned', obligation: 'deposit_pending' },
    };
    vi.mocked(listSupportQueue).mockResolvedValue([pending]);
    vi.mocked(reconcileModalityErasure).mockResolvedValue(pending.protocol);
    render(<MemoryRouter><RideSupportQueue /></MemoryRouter>);
    expect(await screen.findByText(/Locação sem motorista · Registro reserva-123/)).toBeVisible();
    expect(screen.getByText('Situação: Veículo devolvido.')).toBeVisible();
    expect(screen.getByText(/Aguarda a conciliação da caução/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Abrir conciliação da modalidade' })).toHaveAttribute('href', '/admin/corridas/modalidades?cadastro=locacao&registro=reserva-123');
    expect(screen.queryByLabelText('Resultado do atendimento')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Encerrar atendimento' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Conferir encerramento da obrigação' }));
    await waitFor(() => expect(reconcileModalityErasure).toHaveBeenCalledExactlyOnceWith(pending.protocol));
    expect(await screen.findByText(/A revisão segue aberta enquanto houver obrigação pendente/)).toBeVisible();
    expect(resolveSupportRequest).not.toHaveBeenCalled();
  });

  it('distingue a conciliação do operador do cadastro e mostra a revisão já concluída sem ações', async () => {
    const item: SupportQueueItem = {
      ...baseItem, leg: null, kind: 'ride_modality_deletion_review', reason: null, can_claim: false,
      erasure: { modality: 'transit', record_id: 'solicitacao-1', state: 'in_use', obligation: 'operator_pending' },
    };
    vi.mocked(listSupportQueue)
      .mockResolvedValueOnce([item])
      .mockResolvedValue([{ ...item, resolved_at: '2026-11-27T14:30:00Z', erasure: { ...item.erasure!, state: 'ended', obligation: 'erased' } }]);
    render(<MemoryRouter><RideSupportQueue /></MemoryRouter>);
    expect(await screen.findByText(/A conciliação chega pela integração do operador/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Consultar cadastro do operador' })).toHaveAttribute('href', '/admin/corridas/modalidades?cadastro=transito&registro=solicitacao-1');
    fireEvent.click(screen.getByRole('button', { name: 'Atualizar fila' }));
    expect(await screen.findByText(/Dados operacionais da pessoa removidos/)).toBeVisible();
    expect(screen.getByText(/Encerrado em/)).toBeVisible();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Conferir encerramento da obrigação' })).not.toBeInTheDocument();
  });
});
