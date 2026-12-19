import type { Json } from '../lib/database.types';
import { AppError } from '../lib/errors';
import { stripImageMetadata } from '../lib/imageMetadata';
import { locate } from '../platform/geolocation';
import { recordConsent } from './account';
import { db, unwrap } from './client';
import type { TeamShift } from './teamShifts';
import type { BookingStatus } from './proAgenda';

export type ClockKind = 'in' | 'out';

export interface ClockMark {
  kind: ClockKind;
  method: 'qr' | 'gps' | 'manual';
  worked_at: string;
  reason: string | null;
  attachment: boolean;
}

export interface AttendanceShift extends Omit<TeamShift, 'conflict'> {
  provider_id: string;
  provider_name: string;
  team_name: string;
  manager: boolean;
  unit: string;
  sector: string;
  radius_m: number | null;
  marks: ClockMark[];
  validated_at: string | null;
  closed_at: string | null;
  booking_id: string | null;
  booking_status: BookingStatus | null;
}

export interface AttendanceReport {
  user_id: string;
  shifts: AttendanceShift[];
}

const messages = new Map([
  ['expired_qr', 'O QR Code venceu ou pertence a outro registro. Leia o código atualizado do gestor.'],
  ['checkin_window', 'Escolha um horário até duas horas antes ou depois do horário previsto para esse registro.'],
  ['invalid_justification', 'Confira a justificativa e o horário. A saída deve ocorrer após a entrada e nenhum horário pode ser futuro.'],
  ['gps_unavailable', 'Não foi possível verificar sua posição. Use o QR Code ou justifique o horário.'],
  ['outside_radius', 'Você está fora do raio permitido pela equipe. Verifique o local ou justifique o horário.'],
  ['proof_invalid', 'Anexe uma foto ou um PDF válido de até 2 MB.'],
  ['invalid_transition', 'O estado deste plantão mudou. Atualize a lista para conferir os registros.'],
]);

export const attendanceDashboard = async (): Promise<AttendanceReport> =>
  unwrap(await db().rpc('team_attendance_dashboard'));

type AttendanceAction = 'code' | 'mark' | 'proof' | 'validate' | 'return' | 'close' | 'no_show';
export async function attendanceAction<T = { booking_id?: string | null }>(
  action: AttendanceAction, shiftId: string, values: Record<string, Json | undefined> = {},
): Promise<T> {
  const response = await db().rpc('team_attendance_action', {
    p_action: action,
    p_data: { ...values, shift_id: shiftId },
  });
  if (response.error) {
    const message = messages.get(response.error.message);
    if (message) throw new AppError('invalid_input', { message });
  }
  return unwrap(response);
}

export const clockByLocation = async (shiftId: string, kind: ClockKind, userId: string) => {
  await recordConsent(userId, 'location', true);
  const { coords, error } = await locate({ maximumAge: 0 });
  if (!coords) throw new AppError('invalid_input', { message: error ?? messages.get('gps_unavailable') });
  return attendanceAction('mark', shiftId, { method: 'gps', kind, ...coords });
};

const MAX_FILE_SIZE = 2 * 1024 * 1024;
const proofTypes = new Map([
  ['image/png', 'png'], ['image/jpeg', 'jpg'], ['image/webp', 'webp'], ['application/pdf', 'pdf'],
]);

export const prepareProof = async (file: File) => {
  const cleaned = await stripImageMetadata(file, undefined, MAX_FILE_SIZE);
  if (!proofTypes.has(cleaned.type) || cleaned.size > MAX_FILE_SIZE) {
    throw new AppError('invalid_input', { message: messages.get('proof_invalid') });
  }
  return new Promise<{ type: string; base64: string }>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ type: cleaned.type, base64: String(reader.result).split(',')[1] });
    reader.onerror = () => reject(new AppError('invalid_input', { message: messages.get('proof_invalid') }));
    reader.readAsDataURL(cleaned);
  });
};

export const downloadProof = async (shiftId: string, kind: ClockKind) => {
  const { base64, type } = await attendanceAction<{ base64: string; type: string }>('proof', shiftId, { kind });
  if (!proofTypes.has(type)) throw new AppError('invalid_input');
  const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'justificativa-' + (kind === 'in' ? 'entrada' : 'saida') + '.' + proofTypes.get(type);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
};
