// Names and dates shared by the fleet screens (components/mobility/fleet).
import { saoPauloDateTime } from '../../../lib/timezone';
import { VEHICLES } from '../../../pages/mobilidade/driverLabels';
import { type DriverCession } from '../../../services/rideFleets';
import { assignmentName } from './shared';

const MONTH = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
/** "2026-11" → "novembro de 2026". */
export const monthName = (month: string) => {
  const date = new Date(month + '-01T00:00:00Z');
  return Number.isNaN(date.getTime()) ? month : MONTH.format(date);
};
/** Value of a datetime-local field, read as São Paulo wall time → ISO instant; null when unreadable. */
export const toInstant = (value: string): string | null => {
  const [day, time] = value.split('T');
  return saoPauloDateTime(day ?? '', time ?? '')?.toISOString() ?? null;
};
export const personName = (name: string | null) => name ?? 'Pessoa sem nome no perfil';
export const categoryName = (category: string) => (VEHICLES as Record<string, string>)[category] ?? category;
export const cessionNote = (cession: DriverCession, now: number) =>
  cession.status === 'pending_review'
    ? 'Em revisão pela operação: você ainda não recebe ofertas com este veículo.'
    : cession.status === 'approved'
      ? Date.parse(cession.from) > now
        ? 'Aprovada. As ofertas começam no início do período.'
        : 'Aprovada. Você recebe ofertas com este veículo enquanto os documentos dele estiverem em dia.'
      : assignmentName(cession.status);
