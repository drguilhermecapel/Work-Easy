import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { useAsync } from '../../lib/useAsync';
import { attendanceDashboard, type AttendanceShift } from '../../services/teamAttendance';
import { useToast } from '../ui/useToast';
import { occupationLabel } from './agenda';
import { formatMoment } from '../cuidado/format';

export interface AttendanceProps {
  manager: boolean;
  refresh: () => void;
  teamId?: string;
  updatedAt?: number;
}

export const useAttendance = ({ manager, refresh, teamId, updatedAt }: AttendanceProps) => {
  const { authUser } = useAuth();
  const [params, setParams] = useSearchParams();
  const active = params.get('turno');
  const { data, error, loading, reload } = useAsync(attendanceDashboard, authUser?.id ?? '', { keepDataOnError: false });
  const last = useRef(updatedAt);
  useEffect(() => {
    if (last.current !== updatedAt) reload();
    last.current = updatedAt;
  }, [reload, updatedAt]);
  const shifts = data?.shifts.filter(s =>
    s.manager === manager && (!teamId || teamId === s.team_id) && (!active || s.id === active),
  ) ?? [];
  const clearActive = () => {
    const next = new URLSearchParams(params);
    next.delete('turno');
    setParams(next, { replace: true });
  };
  return {
    data, error, loading, shifts, active, clearActive, reload,
    changed: () => {
      if (updatedAt === undefined) reload();
      refresh();
    },
  };
};

export const useAttendanceAction = (refresh: () => void) => {
  const toast = useToast();
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const run = async (operation: () => Promise<unknown>, success?: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await operation();
      if (success) {
        toast.show(success, { tone: 'success' });
        refresh();
      }
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
};

export const elapsedMinutes = (start: string, end: string) => Math.round((Date.parse(end) - Date.parse(start)) / 60000);
export const workedMinutes = (s: AttendanceShift) =>
  s.marks.length === 2 ? elapsedMinutes(s.marks[0].worked_at, s.marks[1].worked_at) : 0;
export const hours = (minutes: number) => Math.floor(minutes / 60) + 'h' + String(minutes % 60).padStart(2, '0');

export const attendanceStatus = (s: AttendanceShift) => {
  if (s.closed_at) return 'Fechado';
  if (s.validated_at) return 'Validado';
  if (s.status === 'no_show') return 'Ausência';
  if (s.marks.length === 2) return 'A validar';
  if (s.marks.length === 1) return 'Em andamento';
  return s.status === 'assigned' ? 'A confirmar' : 'Confirmado';
};

// CSV is opened in spreadsheets. Treat labels, including names that look like
// formulas, as data. Monetary columns are numeric Brazilian decimal values.
const cell = (value: string | number) => {
  if (typeof value === 'number') return (value / 100).toFixed(2).replace('.', ',');
  const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
};
export const attendanceCsv = (shifts: AttendanceShift[]) => {
  const rows = [
    ['Equipe', 'Unidade', 'Setor', 'Profissional', 'Serviço', 'Início', 'Fim', 'Previsto', 'Entrada', 'Saída',
      'Trabalhado', 'Situação', 'Contratação', 'Previsto (R$)', 'Fechado (R$)', 'Comissão (R$)', 'Repasse (R$)'],
    ...shifts.map(s => [
      s.team_name, s.unit, s.sector, s.provider_name, occupationLabel(s.occupation_slug),
      formatMoment(s.starts_at), formatMoment(s.ends_at), hours(elapsedMinutes(s.starts_at, s.ends_at)),
      s.marks[0] ? formatMoment(s.marks[0].worked_at) : '', s.marks[1] ? formatMoment(s.marks[1].worked_at) : '',
      hours(workedMinutes(s)), attendanceStatus(s), s.intermediated ? 'Work Easy' : 'Interna', s.rate_cents,
      s.closed_at ? s.rate_cents : 0, s.closed_at ? s.fee_cents : 0, s.closed_at ? s.rate_cents - s.fee_cents : 0,
    ]),
  ];
  return '\uFEFF' + rows.map(row => row.map(cell).join(';')).join('\r\n');
};

export const exportAttendance = (shifts: AttendanceShift[]) => {
  const url = URL.createObjectURL(new Blob([attendanceCsv(shifts)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'plantoes.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
};
