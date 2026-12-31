import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setUiSize } from '../../lib/uiSize';
import { BoardingPin, RideCommunication } from '../../components/mobility/safety/RideCommunication';
import { Incident } from '../../components/mobility/safety/Incident';
import SimpleIncident from '../../components/mobility/safety/SimpleIncident';
import { ocorrencia } from '../../copy/corrida/ajuda';
import { RideSafetyAdmin } from '../../components/mobility/safety/RideSafetyAdmin';
import { RideDisplayMode } from '../../components/mobility/safety/common';
import { RideTrust } from '../../components/mobility/safety/Trust';
import { safety, type SafetyAdminCase, type SafetyStatus, type TrustStatus } from '../../services/rideSafety';
import { claimSupportRequest } from '../../services/rideSupport';

vi.mock('../../services/rideSafety', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../services/rideSafety')>();
  return {
    ...original,
    safety: {
      ...original.safety,
      pin: vi.fn(),
      board: vi.fn(),
      invite: vi.fn(),
      revoke: vi.fn(),
      report: vi.fn(),
      block: vi.fn(),
      access: vi.fn(),
      cases: vi.fn(),
      appeals: vi.fn(),
    },
  };
});
vi.mock('../../services/rideSupport', () => ({ claimSupportRequest: vi.fn() }));
const refresh = vi.fn();
const status: SafetyStatus = {
  role: 'passenger',
  status: 'boarded',
  simulation: true,
  wellness: 'stale_signal',
  vehicle: null,
  location: null,
  dial: null,
  policy: null,
  recording_allowed: false,
  notice_given: false,
  media_enabled: false,
  cases: [],
  lost_checks: [],
};
const trust: TrustStatus = {
  role: 'passenger',
  can_rate: false,
  my_stars: null,
  can_block: true,
  blocked: false,
  cue: null,
  assistance: null,
  sharing: null,
  restrictions: [],
};
beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});
describe('Segurança por trecho', () => {
  it('mostra o PIN do servidor após escolha do passageiro, legível com ampliação', async () => {
    vi.mocked(safety.pin).mockResolvedValue({ pin: '017459', expires_at: '2026-11-27T16:00:00Z' });
    render(
      <>
        <RideDisplayMode />
        <BoardingPin leg="leg-a" driver={false} refresh={refresh} />
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Modo simplificado/ }));
    expect(document.documentElement).toHaveAttribute('data-ui-size', 'large');
    expect(localStorage.getItem('workeasy:size')).toBe('large');
    setUiSize('normal');
    fireEvent.click(screen.getByRole('button', { name: /Gerar PIN/ }));
    expect(await screen.findByText('0 1 7 4 5 9')).toBeVisible();
    expect(safety.pin).toHaveBeenCalledWith('leg-a');
  });
  it('não anuncia embarque quando o backend rejeita o PIN', async () => {
    vi.mocked(safety.board).mockResolvedValue({ ok: false, reason: 'invalid' });
    render(<BoardingPin leg="leg-b" driver refresh={refresh} />);
    fireEvent.change(screen.getByLabelText(/PIN informado/), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: /Confirmar embarque/ }));
    expect(await screen.findByText(/PIN inválido/)).toBeVisible();
    expect(screen.queryByText('Embarque confirmado.')).toBeNull();
  });
  it('gera um convite para a conta selecionada e permite revogá-lo', async () => {
    vi.mocked(safety.invite).mockResolvedValue({
      id: 'share',
      token: 'synthetic-token',
      expires_at: '2026-11-27T16:00:00Z',
    });
    vi.mocked(safety.revoke).mockResolvedValue(true);
    render(
      <MemoryRouter>
        <RideCommunication
          leg="leg-c"
          data={{
            role: 'driver',
            status: 'arriving',
            messages: [],
            shares: [{ id: 'share', expires_at: '2026-11-27T16:00:00Z' }],
          }}
          refresh={refresh}
        />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByText('Conversa e compartilhamento'));
    fireEvent.change(screen.getByLabelText('E-mail do convidado'), { target: { value: 'qa@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gerar convite' }));
    expect(((await screen.findByLabelText('Link para copiar')) as HTMLInputElement).value).toContain(
      '#convite=synthetic-token',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Revogar convite' }));
    await waitFor(() => expect(safety.revoke).toHaveBeenCalledWith('share'));
  });
  it('ensaia o discador e separa o pedido de ajuda de uma chamada', async () => {
    vi.mocked(safety.report).mockResolvedValue('PROTOCOLO-TESTE');
    render(<Incident leg="leg-a" status={status} refresh={refresh} />);
    expect(screen.queryByRole('link')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Ensaiar discador/ }));
    expect(screen.getByText(/Nenhuma chamada foi iniciada/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Preciso de ajuda do plantão' }));
    expect(await screen.findByText(/PROTOCOLO-TESTE/)).toBeVisible();
  });
  it('na tela simples pergunta o que aconteceu, sem segundo discador, coordenadas nem apólice (O35)', async () => {
    vi.mocked(safety.report).mockResolvedValue('PROTOCOLO-TESTE');
    const { container } = render(<SimpleIncident leg="leg-a" refresh={refresh} status={{
      ...status, simulation: false, wellness: null, dial: '190', location: { lat: -23.5, lng: -46.6, at: '2026-12-03T12:00:00Z' } as SafetyStatus['location'],
    }} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(container.textContent).not.toMatch(/-23|apólice|bem-estar/i);
    fireEvent.click(screen.getByRole('button', { name: ocorrencia.avisar }));
    expect(screen.getByText(ocorrencia.escolha)).toBeVisible();
    expect(safety.report).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: ocorrencia.tipos.harassment }));
    fireEvent.click(screen.getByRole('button', { name: ocorrencia.avisar }));
    expect(await screen.findByText(ocorrencia.avisado('PROTOCOLO-TESTE'))).toBeVisible();
    expect(safety.report).toHaveBeenCalledWith('leg-a', 'harassment', expect.any(String));
  });
  it('só oferece a atribuição autorizada e oculta as ocorrências se a releitura falhar', async () => {
    const available: SafetyAdminCase = {
      protocol: 'LIVRE-TESTE',
      leg: 'leg-a',
      category: 'accident',
      severity: 'urgent',
      opened: '2026-12-03T12:00:00Z',
      due_at: null,
      first_response: null,
      resolved_at: null,
      insurance: false,
      claimed_by_me: false,
      can_claim: true,
      updates: [],
      files: [],
    };
    const assigned = { ...available, protocol: 'ATRIBUIDO-TESTE', can_claim: false };
    const claimed = { ...available, claimed_by_me: true, can_claim: false };
    let finishReload!: (cases: SafetyAdminCase[]) => void;
    const pendingReload = new Promise<SafetyAdminCase[]>((resolve) => { finishReload = resolve; });
    vi.mocked(safety.cases)
      .mockResolvedValueOnce([available, assigned])
      .mockRejectedValueOnce(new Error('Não foi possível consultar o plantão.'))
      .mockReturnValueOnce(pendingReload);
    vi.mocked(safety.appeals).mockResolvedValue([]);
    vi.mocked(claimSupportRequest).mockResolvedValue(available.protocol);
    render(<RideSafetyAdmin />);
    fireEvent.click(screen.getByRole('button', { name: 'Segurança, sinistros e recursos do plantão' }));

    const assignedCard = (await screen.findByText(/Protocolo ATRIBUIDO-TESTE/)).closest('article')!;
    expect(within(assignedCard).getByText('Atribuído a outro plantonista.')).toBeVisible();
    expect(within(assignedCard).queryByRole('button', { name: 'Assumir ocorrência' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Assumir ocorrência' }));

    const reload = await screen.findByRole('button', { name: 'Recarregar plantão' });
    expect(claimSupportRequest).toHaveBeenCalledExactlyOnceWith(available.protocol);
    expect(screen.queryByRole('article')).toBeNull();
    fireEvent.click(reload);
    expect(screen.getByRole('status')).toHaveTextContent('Consultando o plantão');
    expect(screen.queryByRole('article')).toBeNull();
    await act(async () => finishReload([claimed, assigned]));
    const claimedCard = (await screen.findByText(/Protocolo LIVRE-TESTE/)).closest('article')!;
    expect(within(claimedCard).getByRole('button', { name: 'Equipe em atendimento' })).toBeVisible();
  });
  it('classifica indisponibilidade adaptada e bloqueia somente novas combinações', async () => {
    vi.mocked(safety.access).mockResolvedValue({ available: false });
    vi.mocked(safety.block).mockResolvedValue(true);
    render(<RideTrust leg="leg-a" data={trust} active refresh={refresh} />);
    fireEvent.click(screen.getByText('Acessibilidade, avaliação e bloqueio'));
    fireEvent.change(screen.getByLabelText('Assistência ao embarcar'), { target: { value: 'wheelchair_vehicle' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar preferências' }));
    expect(await screen.findByText(/Sem par compatível/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Bloquear novas combinações deste par' }));
    await waitFor(() => expect(safety.block).toHaveBeenCalledWith('leg-a', true));
  });
  it.each([[false, 'Bloquear', true], [true, 'Permitir', false]])('com outro motorista na viagem, diz que o bloqueio é do motorista relatado (bloqueado: %s)', async (blocked, verb, asked) => {
    vi.mocked(safety.block).mockResolvedValue(asked);
    render(<RideTrust leg="leg-a" data={{ ...trust, blocked, blocks_reported: true }} active refresh={refresh} />);
    fireEvent.click(screen.getByText('Acessibilidade, avaliação e bloqueio'));
    expect(screen.queryByRole('button', { name: /deste par/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: `${verb} novas combinações com o motorista relatado` }));
    await waitFor(() => expect(safety.block).toHaveBeenCalledWith('leg-a', asked));
  });
});
