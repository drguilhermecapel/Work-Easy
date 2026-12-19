import { findOccupation } from '../../catalog';
import { formatDateBR, saoPauloDateTime, todayInSaoPaulo } from '../../lib/timezone';
import { addDays, dayOf, formatPeriodBR, weekdayOf } from '../../services/proFormat';
import type { ShiftDashboard, TeamShift } from '../../services/teamShifts';

export interface ShiftPanelProps {
  dashboard: ShiftDashboard;
  manager: boolean;
  refresh: () => void;
}

export const occupationLabel = (slug: string) => findOccupation(slug)?.name ?? slug;
export const memberLabel = (dashboard: ShiftDashboard, teamId: string, userId: string) =>
  userId === dashboard.user_id ? 'Você' :
    dashboard.members.find(row => row.team_id === teamId && row.user_id === userId)?.name || 'Profissional';

type Range = Pick<TeamShift, 'starts_at' | 'ends_at'>;
export const formatShift = ({ starts_at, ends_at }: Range) =>
  formatPeriodBR({ start: new Date(starts_at), end: new Date(ends_at) });

export const isUpcoming = (shift: TeamShift, now: number) =>
  ['assigned', 'confirmed'].includes(shift.status) && Date.parse(shift.starts_at) > now;

export const shiftPeriod = (from: string, to: string) => {
  const start = saoPauloDateTime(from.slice(0, 10), from.slice(11));
  const end = saoPauloDateTime(to.slice(0, 10), to.slice(11));
  if (!start || !end || end <= start) return null;
  return { starts_at: start.toISOString(), ends_at: end.toISOString() };
};

// A jornada que cruza a meia-noite aparece nos dois dias, exceto quando termina às 00h.
export const daysOf = (shift: Range) => ({
  first: dayOf(new Date(shift.starts_at)),
  last: dayOf(new Date(Date.parse(shift.ends_at) - 1)),
});

export type View = 'dia' | 'semana' | 'mes' | 'lista';
const monthOffset = (date: string, months: number) => {
  const [year, month] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 10);
};
export const advance = (date: string, view: View, direction: number) => {
  const next = view === 'mes' ? monthOffset(date, direction) : addDays(date, direction * (view === 'semana' ? 7 : 1));
  return validDay(next) ? next : date;
};

export const calendarRange = (date: string, view: View) => {
  if (view === 'mes') return { first: monthOffset(date, 0), last: addDays(monthOffset(date, 1), -1) };
  if (view === 'semana') {
    const first = addDays(date, -((weekdayOf(date) + 6) % 7));
    return { first, last: addDays(first, 6) };
  }
  return { first: date, last: date };
};

export const calendarLabel = (date: string, view: View) => {
  const { first, last } = calendarRange(date, view);
  if (view === 'semana') return `${formatDateBR(first)} a ${formatDateBR(last)}`;
  if (view === 'mes') {
    return new Date(first).toLocaleDateString('pt-BR', { timeZone: 'UTC', month: 'long', year: 'numeric' });
  }
  return formatDateBR(date);
};

export const calendarDays = (date: string, view: View) => {
  const { first, last } = calendarRange(date, view);
  const days: string[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);
  return days;
};

// Neighbouring dates and the next month must still fit a four-digit ISO year.
const validDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= '0101-01-01' && day < '9999-01-01'
  && !!saoPauloDateTime(day, '12:00');
export const dateParam = (day: string | null) => day && validDay(day) ? day : todayInSaoPaulo();

/** The same account can run one team and work in another. Keep the two views separate. */
export const scopedDashboard = (data: ShiftDashboard, manager: boolean, teamId?: string): ShiftDashboard => {
  const teams = data.teams.filter(team => (team.manager_id === data.user_id) === manager && (!teamId || team.id === teamId));
  const ids = new Set(teams.map(team => team.id));
  const shifts = data.shifts.filter(shift => ids.has(shift.team_id)
    // After leaving, keep personal history even when that team is absent from the selector.
    || (!manager && !teamId && shift.provider_id === data.user_id))
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const shiftIds = new Set(shifts.map(shift => shift.id));
  return {
    ...data, teams, shifts,
    members: data.members.filter(member => ids.has(member.team_id)),
    applications: data.applications.filter(row => shiftIds.has(row.shift_id)),
    changes: data.changes.filter(row => ids.has(row.team_id)),
    alerts: data.alerts.filter(row => ids.has(row.team_id)),
    messages: data.messages.filter(row => ids.has(row.team_id)),
    blocks: manager ? [] : data.blocks,
  };
};
