import type { Json } from '../lib/database.types';
import { AppError } from '../lib/errors';
import { db, unwrap } from './client';

export interface ShiftTeam {
  id: string;
  manager_id: string;
  name: string;
  unit: string;
  sector: string;
  min_rest_hours: number;
  max_weekly_hours: number;
  alerts: boolean;
  latitude: number | null;
  longitude: number | null;
  radius_m: number;
  gps_enabled?: boolean;
}

export interface ShiftMember {
  team_id: string;
  user_id: string;
  name: string;
  occupations: string[];
}

export interface ShiftBlock {
  id: string;
  starts_at: string;
  ends_at: string;
}

export interface TeamShift extends ShiftBlock {
  team_id: string;
  occupation_slug: string;
  rate_cents: number;
  fee_cents: number;
  intermediated: boolean;
  provider_id: string | null;
  status: 'open' | 'assigned' | 'confirmed' | 'checked_in' | 'completed' | 'canceled' | 'no_show';
  conflict: boolean;
}

export interface ShiftApplication {
  shift_id: string;
  provider_id: string;
  status: 'applied' | 'declined' | 'selected';
}

export interface ShiftChange {
  id: string;
  team_id: string;
  shift_id: string;
  requester_id: string;
  kind: 'cover' | 'pass' | 'swap';
  target_id: string | null;
  other_shift_id: string | null;
  status: 'pending' | 'accepted' | 'approved' | 'rejected' | 'canceled';
}

interface ShiftAlert {
  id: string;
  team_id: string;
  body: string;
  created_at: string;
}

export interface ShiftDashboard {
  user_id: string;
  occupations: string[];
  publish_occupations: string[];
  teams: ShiftTeam[];
  members: ShiftMember[];
  shifts: TeamShift[];
  applications: ShiftApplication[];
  changes: ShiftChange[];
  blocks: ShiftBlock[];
  messages: (ShiftAlert & { user_id: string })[];
  alerts: ShiftAlert[];
}

const explanations = new Map([
  ['active_team_shift', 'Há plantões em andamento ou agendados. Resolva a escala antes de sair ou remover o profissional.'],
  ['team_shift_closed', 'Este plantão mudou ou já foi encerrado. Atualize a escala.'],
  ['team_shift_invalid', 'Confira o serviço, os horários e os dados da escala.'],
  ['team_invite_invalid', 'Convite inválido, usado ou vencido. Peça um novo código ao gestor.'],
  ['team_change_pending', 'Já existe uma solicitação em andamento para este plantão.'],
  ['team_rest_limit', 'O intervalo de descanso entre plantões é menor que o mínimo da equipe.'],
  ['team_hours_limit', 'O plantão ultrapassa o limite de horas semanais da equipe.'],
]);

export const teamDashboard = async (): Promise<ShiftDashboard> =>
  unwrap(await db().rpc('team_shifts_dashboard'));

export const teamAction = async (
  action: string,
  data: Record<string, Json | undefined>,
): Promise<{ id?: string; code?: string }> => {
  const result = await db().rpc('team_shifts_action', { p_action: action, p_data: data });
  if (result.error) {
    const message = explanations.get(result.error.message);
    if (message) throw new AppError('invalid_input', { message, cause: result.error });
  }
  return unwrap(result);
};

type AgendaShift = Pick<TeamShift, 'id' | 'starts_at' | 'ends_at' | 'occupation_slug' | 'status'> & {
  team: string;
  unit: string;
  sector: string;
};

export const listTeamAgenda = async () => {
  const shifts = unwrap<AgendaShift[]>(await db().rpc('team_shift_agenda'));
  return shifts.map(({ starts_at, ends_at, ...item }) => ({
    ...item,
    period: { start: new Date(starts_at), end: new Date(ends_at) },
  }));
};
