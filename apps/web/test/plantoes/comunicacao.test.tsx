import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Comunicacao from '../../components/plantoes/Comunicacao';
import { teamAction, type ShiftDashboard } from '../../services/teamShifts';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('../../services/client', async importOriginal => ({
  ...await importOriginal<typeof import('../../services/client')>(),
  db: () => ({ rpc }),
}));

const dashboard: ShiftDashboard = {
  user_id: 'me', shifts: [], blocks: [], changes: [], applications: [], alerts: [], occupations: [], publish_occupations: [],
  teams: ['Centro', 'Sul'].map(name => ({
    id: name, name, manager_id: 'owner', unit: name, sector: 'Recepção', min_rest_hours: 0, max_weekly_hours: 60,
    latitude: null, longitude: null, radius_m: 150, alerts: true,
  })),
  members: [],
  messages: [{ id: 'a', body: 'Troca de turno amanhã', user_id: 'me', team_id: 'Centro', created_at: '2030-01-01T18:30:00Z' }],
};

describe('Avisos e recados de plantões', () => {
  it('separa equipes e descarta o rascunho antes de publicar em outra equipe', async () => {
    const refresh = vi.fn();
    const user = userEvent.setup();
    rpc.mockResolvedValue({ data: {}, error: null });
    render(<Comunicacao dashboard={dashboard} refresh={refresh} />);
    expect(screen.getByText('Troca de turno amanhã')).toBeInTheDocument();
    await user.type(screen.getByRole('textbox'), 'Rascunho privado');
    await user.selectOptions(screen.getByRole('combobox'), 'Sul');
    expect(screen.queryByText('Troca de turno amanhã')).toBeNull();
    expect(screen.getByRole('textbox')).toHaveValue('');
    expect(screen.getByRole('button', { name: 'Enviar recado' })).toBeDisabled();
    await user.type(screen.getByRole('textbox'), '  Bom dia! ');
    await user.click(screen.getByRole('button', { name: 'Enviar recado' }));
    expect(rpc).toHaveBeenCalledWith('team_shifts_action', { p_action: 'message', p_data: { team_id: 'Sul', body: 'Bom dia!' } });
    await user.click(screen.getByRole('checkbox'));
    expect(rpc).toHaveBeenCalledWith('team_shifts_action', { p_action: 'alerts', p_data: { team_id: 'Sul', enabled: false } });
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  });
  it('traduz a recusa sem expor erros internos do banco', async () => {
    rpc.mockResolvedValue({ error: { message: 'team_invite_invalid' }, data: null });
    await expect(teamAction('join', { code: 'bad' })).rejects.toThrow('Convite inválido');
  });
});
