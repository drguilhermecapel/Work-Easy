import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ReactNode } from 'react';
import { expectAccessibleScreen } from '../a11y/contract';
import { AppError } from '../../lib/errors';
import { teamAction, teamDashboard, type ShiftDashboard, type TeamShift } from '../../services/teamShifts';
import ToastProvider from '../../components/ui/ToastProvider';
import Plantoes from '../../pages/plantoes/Plantoes';
import { advance, calendarDays, daysOf, scopedDashboard, shiftPeriod } from '../../components/plantoes/agenda';
import Equipes from '../../components/plantoes/Equipes';
import Publicar from '../../components/plantoes/Publicar';
import Escala from '../../components/plantoes/Escala';
import Trocas from '../../components/plantoes/Trocas';
import Ausencias from '../../components/plantoes/Ausencias';

vi.mock('../../services/teamShifts', () => ({ teamAction: vi.fn(), teamDashboard: vi.fn() }));
vi.mock('../../contexts/AuthContext', () => ({
  useAuth: () => ({ mode: 'backend', authUser: { id: 'ana' }, loading: false, isAuthenticated: true }),
}));
vi.mock('../../components/TermsGate', () => ({ default: ({ children }: { children: ReactNode }) => children }));

const now = Date.parse('2032-02-26T13:00:00Z');
const shift: TeamShift = {
  id: 'a', team_id: 'centro', occupation_slug: 'baba', status: 'assigned', provider_id: 'ana',
  starts_at: '2032-02-28T22:00:00-03:00', ends_at: '2032-02-29T07:00:00-03:00',
  rate_cents: 33000, fee_cents: 3300, conflict: false, intermediated: true,
};
const another: TeamShift = { ...shift, id: 'b', provider_id: 'bia', starts_at: '2032-03-02T08:00:00-03:00', ends_at: '2032-03-02T14:00:00-03:00' };
const opening: TeamShift = { ...shift, id: 'c', status: 'open', provider_id: null };
const dashboard: ShiftDashboard = {
  user_id: 'ana', occupations: ['baba'], publish_occupations: ['baba', 'medico-emergencista'],
  teams: [{
    id: 'centro', manager_id: 'paulo', name: 'Cuidadores', unit: 'Centro', sector: 'Infantil', alerts: true,
    latitude: null, longitude: null, radius_m: 150, min_rest_hours: 8, max_weekly_hours: 44,
  }],
  members: ['ana', 'bia', 'paulo'].map(id => ({ team_id: 'centro', user_id: id, name: id.toUpperCase(), occupations: ['baba'] })),
  shifts: [shift, another, opening],
  applications: [], messages: [], alerts: [], blocks: [], changes: [],
};
const props = { dashboard, now, manager: false, refresh: vi.fn() };
const manager = { ...props, manager: true, dashboard: { ...dashboard, user_id: 'paulo' } };

const show = (children: ReactNode, path = '/plantoes') =>
  render(<MemoryRouter initialEntries={[path]}><ToastProvider>{children}</ToastProvider></MemoryRouter>);
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(teamAction).mockResolvedValue({});
  vi.mocked(teamDashboard).mockResolvedValue(dashboard);
});

describe('dias de plantão no horário de Brasília', () => {
  it('considera dias bissextos, segunda-feira como início da semana e o limite exclusivo da meia-noite', () => {
    expect(calendarDays('2032-02-03', 'mes')).toHaveLength(29);
    expect(calendarDays('2032-02-29', 'semana')[0]).toBe('2032-02-23');
    expect(advance('2032-01-31', 'mes', 1)).toBe('2032-02-01');
    expect(daysOf(shift)).toEqual({ first: '2032-02-28', last: '2032-02-29' });
    expect(daysOf({ ...shift, ends_at: '2032-02-29T03:00:00Z' }).last).toBe('2032-02-28');
    expect(shiftPeriod('2032-02-28T13:00', '2032-02-28T12:00')).toBeNull();
  });

  it('separa a gestão e a agenda pessoal e conserva o histórico próprio ao sair', () => {
    const previous = { ...shift, team_id: 'outra', status: 'completed' as const };
    const both = { ...dashboard, shifts: [...dashboard.shifts, previous], teams: [
      ...dashboard.teams, { ...dashboard.teams[0], id: 'sul', manager_id: 'ana' },
    ] };
    expect(scopedDashboard(both, true).teams.map(row => row.id)).toEqual(['sul']);
    expect(scopedDashboard(both, true).shifts).toEqual([]);
    expect(scopedDashboard(both, false).shifts).toContain(previous);
    expect(scopedDashboard(both, false, 'centro').shifts).not.toContain(previous);
  });

  it('abre o dia solicitado, permite consultar mês e lista e atualiza ao receber foco', async () => {
    show(<Plantoes />, '/plantoes?dia=2032-02-29');
    expect(await screen.findByRole('heading', { name: '29/02/2032' })).toBeVisible();
    expect(screen.getByText(/Comissão prevista/)).toHaveTextContent(/33,00.*297,00/);
    click('Mês');
    click('29/02/2032, 1 plantão');
    click('Lista');
    expectAccessibleScreen();
    fireEvent.focus(window);
    await waitFor(() => expect(teamDashboard).toHaveBeenCalledTimes(2));
  });
});

describe('equipes e vagas', () => {
  it('cria a equipe com regras, unidade e geolocalização opcional', () => {
    show(<Equipes {...manager} dashboard={{ ...manager.dashboard, teams: [] }} />);
    fill('Nome da equipe', 'Plantão da manhã');
    fill('Unidade', 'Centro');
    fill('Setor', 'Infantil');
    fill('Descanso mínimo entre plantões (h)', '11');
    fill('Limite de horas por semana', '44');
    fireEvent.click(screen.getByRole('checkbox'));
    fill('Latitude', '-23.5');
    fill('Longitude', '-46.6');
    expectAccessibleScreen();
    click('Salvar equipe');
    expect(teamAction).toHaveBeenCalledWith('create_team', {
      name: 'Plantão da manhã', unit: 'Centro', sector: 'Infantil', min_rest_hours: 11, max_weekly_hours: 44,
      latitude: -23.5, longitude: -46.6, radius_m: 150,
    });
  });

  it('gera convite da equipe certa e mostra o código somente depois da resposta', async () => {
    vi.mocked(teamAction).mockResolvedValue({ code: 'abc123' });
    show(<Equipes {...manager} />);
    click('Gerar convite');
    expect(await screen.findByText('abc123')).toBeVisible();
    expect(teamAction).toHaveBeenCalledWith('invite', { team_id: 'centro' });
  });

  it('ao remover alguém, avisa que os convites não usados deixam de valer e tira o código da tela', async () => {
    vi.mocked(teamAction).mockResolvedValueOnce({ code: 'abc123' });
    show(<Equipes {...manager} />);
    click('Gerar convite');
    await screen.findByText('abc123');
    fireEvent.click(screen.getByText('Participantes e habilitações (3)'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Remover da equipe' })[0]);
    expect(screen.getByText(
      'Remover ANA desta equipe? Os convites ainda não usados deixam de valer: quem for entrar precisará de outro.',
    )).toBeVisible();
    click('Sim, remover');
    await waitFor(() => expect(screen.queryByText('abc123')).toBeNull());
    expect(teamAction).toHaveBeenLastCalledWith('remove', { team_id: 'centro', user_id: 'ana' });
    expect(screen.getByRole('button', { name: 'Gerar convite' })).toBeEnabled();
  });

  it('mantém o código na tela quando a remoção não acontece', async () => {
    vi.mocked(teamAction).mockResolvedValueOnce({ code: 'abc123' }).mockRejectedValueOnce(new AppError('offline'));
    show(<Equipes {...manager} />);
    click('Gerar convite');
    await screen.findByText('abc123');
    fireEvent.click(screen.getByText('Participantes e habilitações (3)'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Remover da equipe' })[0]);
    click('Sim, remover');
    expect(await screen.findByRole('alert')).toBeVisible();
    expect(screen.getByText('abc123')).toBeVisible();
  });

  it('envia convite sem espaços e somente se houver habilitação', () => {
    show(<Equipes {...props} />);
    fill('Código de convite do gestor', ' abc123 ');
    click('Entrar na equipe');
    expect(teamAction).toHaveBeenCalledWith('join', { code: 'abc123' });
  });

  it('publica em lote por serviço e calcula o valor em centavos, inclusive para plantões noturnos', () => {
    show(<Publicar {...manager} />);
    click('Publicar vagas');
    fill('Serviço exigido', 'baba');
    fill('Início', '2032-02-28T22:00');
    fill('Término', '2032-03-01T08:00');
    fill('Valor por plantão (R$)', '305,50');
    expect(screen.getByRole('button', { name: 'Publicar vaga' })).toBeDisabled();
    fill('Término', '2032-02-29T08:00');
    fill('Número de plantões', '3');
    expectAccessibleScreen();
    click('Publicar 3 vagas');
    expect(teamAction).toHaveBeenCalledWith('publish', {
      team_id: 'centro', occupation_slug: 'baba', starts_at: '2032-02-29T01:00:00.000Z', ends_at: '2032-02-29T11:00:00.000Z',
      rate_cents: 30550, count: 3, repeat_days: 7, intermediated: true,
    });
  });

  it('mostra um conflito antes da candidatura e permite recusar a vaga', () => {
    show(<Escala {...props} vacancies dashboard={{ ...dashboard, shifts: [{ ...opening, conflict: true }] }} />);
    expect(screen.getByRole('button', { name: 'Candidatar-se' })).toBeDisabled();
    click('Recusar vaga');
    expect(teamAction).toHaveBeenCalledWith('decline', { shift_id: 'c' });
  });

  it('mostra candidaturas e permite ao gestor selecionar um profissional', () => {
    show(<Escala {...manager} vacancies dashboard={{ ...manager.dashboard, applications: [
      { shift_id: 'c', provider_id: 'bia', status: 'applied' },
    ] }} />);
    expect(screen.getByText('BIA')).toBeVisible();
    click('Selecionar');
    expect(teamAction).toHaveBeenCalledWith('select', { shift_id: 'c', provider_id: 'bia' });
  });

  it('registra indisponibilidade com os horários de Brasília', () => {
    show(<Ausencias {...props} />);
    fill('Início', '2032-02-28T12:00');
    fill('Término', '2032-02-28T13:00');
    click('Bloquear período');
    expect(teamAction).toHaveBeenCalledWith('block', { starts_at: '2032-02-28T15:00:00.000Z', ends_at: '2032-02-28T16:00:00.000Z' });
  });
});

describe('trocas, passagem e substituição', () => {
  it.each([
    ['Pedir substituição à equipe', { kind: 'cover' }],
    ['Passar para um colega', { kind: 'pass', target_id: 'bia' }],
    ['Trocar por outro plantão', { kind: 'swap', target_id: 'bia', other_shift_id: 'b' }],
  ] as const)('envia somente os campos necessários em %s', (label, info) => {
    show(<Trocas {...props} />, '/plantoes?aba=trocas&turno=a');
    fireEvent.click(screen.getByLabelText(label));
    if (info.kind !== 'cover') fill('Colega habilitado', 'bia');
    if (info.kind === 'swap') fill('Plantão que vou assumir', 'b');
    expectAccessibleScreen();
    click('Enviar solicitação');
    expect(teamAction).toHaveBeenCalledWith('change', { shift_id: 'a', ...info });
  });

  it('a aprovação cabe à gestão após o aceite do colega', () => {
    show(<Trocas {...manager} dashboard={{ ...manager.dashboard, changes: [{
      id: 'pedido', team_id: 'centro', shift_id: 'a', requester_id: 'ana', kind: 'swap',
      target_id: 'bia', other_shift_id: 'b', status: 'accepted',
    }] }} />);
    expect(screen.queryByRole('button', { name: 'Aceitar troca' })).toBeNull();
    click('Aprovar mudança');
    expect(teamAction).toHaveBeenCalledWith('approve_change', { change_id: 'pedido' });
  });
});

describe('transições e limites da escala', () => {
  it('mantém as escalas privadas até a entrada em uma equipe', async () => {
    vi.mocked(teamDashboard).mockResolvedValue({ ...dashboard, teams: [], shifts: [], occupations: [] });
    show(<Plantoes />, '/plantoes?aba=vagas');
    expect(await screen.findByRole('link', { name: 'Consultar cadastro' })).toHaveAttribute('href', '/pro/cadastro');
    expect(screen.queryByLabelText('Código de convite do gestor')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Vagas abertas' })).toBeNull();
    expectAccessibleScreen();
  });

  it('identifica quem se candidatou e permite retirar a candidatura', () => {
    show(<Escala {...props} vacancies dashboard={{ ...dashboard, applications: [
      { shift_id: 'c', provider_id: 'ana', status: 'applied' },
    ] }} />);
    click('Retirar candidatura');
    expect(teamAction).toHaveBeenCalledWith('decline', { shift_id: 'c' });
  });

  it('só deixa confirmar o plantão antes da hora de início', () => {
    const path = '/plantoes?dia=2032-02-28';
    const first = show(<Escala {...props} />, path);
    click('Confirmar presença');
    expect(teamAction).toHaveBeenCalledWith('confirm', { shift_id: 'a' });
    first.unmount();
    show(<Escala {...props} now={Date.parse(shift.starts_at)} />, path);
    expect(screen.queryByRole('button', { name: 'Confirmar presença' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Trocar ou passar plantão' })).toBeNull();
  });

  it.each(['no_show', 'canceled'] as const)('não prevê cobrança ou repasse para %s', status => {
    show(<Escala {...props} dashboard={{ ...dashboard, shifts: [{ ...shift, status }] }} />, '/plantoes?dia=2032-02-28');
    expect(screen.getByText('Sem cobrança')).toBeVisible();
    expect(screen.queryByText(/Líquido previsto/)).toBeNull();
  });

  it('permite que um colega habilitado aceite a cobertura sem aprovar a própria alteração', () => {
    show(<Trocas {...props} dashboard={{ ...dashboard, changes: [{
      id: 'cobertura', team_id: 'centro', shift_id: 'b', requester_id: 'bia', kind: 'cover',
      target_id: null, other_shift_id: null, status: 'pending',
    }] }} />);
    expect(screen.queryByRole('button', { name: 'Aprovar mudança' })).toBeNull();
    click('Oferecer cobertura');
    expect(teamAction).toHaveBeenCalledWith('accept_change', { change_id: 'cobertura' });
  });
});
