import { simples } from '../../copy/trabalho/simples';
import { dayInWords } from '../../lib/dayInWords';
import type { Period } from '../../lib/tstzrange';
import type { BookingStatus } from '../../services/bookings';
import { addDays, dayOf, dayRange, formatPeriodBR, timeOf } from '../../services/proFormat';

// The jobs of who works, by date and state. `today` is always the São Paulo day read together with the data.

/** What the screens of the work read of a booking. */
export interface Job {
  id: string;
  client_id: string | null;
  occupation_slug: string;
  origin: 'platform' | 'own';
  status: BookingStatus;
  period: Period;
  clientName: string | null;
  price_cents: number;
  platform_fee_cents?: number;
  /** The district the client told when booking (DD248). */
  neighborhoods?: { name: string } | null;
  notes: string | null;
  canceled_reason: string | null;
}

export const ENDED: BookingStatus[] = ['canceled', 'completed', 'released'];

const { hoje, amanha } = simples.proposta;
/** Beyond this the day of the week says little and the year may change: the whole date is clearer. */
const NAMED_DAYS = 60;

/** "Hoje, 13:00 às 15:00", "Amanhã, …" or "Quinta, 24/12, …"; far, past and overnight jobs keep the whole date. */
export const jobWhen = (period: Period, today: string): string => {
  const day = dayOf(period.start);
  const overnight = dayOf(new Date(period.end.getTime() - 1)) !== day;
  if (overnight || day < today || day > addDays(today, NAMED_DAYS)) return formatPeriodBR(period);
  const words = dayInWords(day);
  const name = day === today ? hoje : day === addDays(today, 1) ? amanha : words.charAt(0).toUpperCase() + words.slice(1);
  return `${name}, ${timeOf(period.start)} às ${timeOf(period.end)}`;
};

/** Its day came, or already went by. */
export const isDue = (period: Period, today: string): boolean => period.start < dayRange(today).end;

/** Up to tomorrow: the jobs whose address and phone are read together with the list. */
export const isNear = (period: Period, today: string): boolean => isDue(period, addDays(today, 1));

/**
 * Still on the list of the person. A started or paid job asks for a tap even after its hour. An accepted one stays
 * until its day is over, because who is late still needs the address and the phone.
 */
export const isOpen = ({ status, period }: Pick<Job, 'status' | 'period'>, now: number, today: string): boolean => {
  if (ENDED.includes(status)) return false;
  if (status === 'paid' || status === 'in_progress') return true;
  return period.end.getTime() > (status === 'accepted' ? dayRange(today).start.getTime() : now);
};

/** The one job whose button is the main one of the list: who waits for an answer, then what is going on, then what is for today. */
export const mainJob = (jobs: readonly Pick<Job, 'id' | 'status' | 'period'>[], today: string): string | undefined =>
  (jobs.find(item => item.status === 'requested') ??
    jobs.find(item => item.status === 'in_progress') ??
    jobs.find(item => (item.status === 'accepted' || item.status === 'paid') && isDue(item.period, today)))?.id;
