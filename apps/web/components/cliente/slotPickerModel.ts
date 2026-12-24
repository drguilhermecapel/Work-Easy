// Plan SC-08: the rules behind components/cliente/SlotPicker.tsx, kept apart so they can be tested without a screen.
import { addDays } from '../../pages/cliente/pedidoGuiadoModel';
import { saoPauloDateTime, todayInSaoPaulo } from '../../lib/timezone';
import type { Period } from '../../lib/tstzrange';

/** Length of a slot looked up in the provider's agenda (half a day, the usual home service). */
export const SLOT_MINUTES = 240;

/** How many slots the screen offers first. */
export const FIRST_SLOTS = 3;

/** How far ahead the first slots are looked for, and how far "Outro dia" goes. */
export const SEARCH_DAYS = 14;
export const OTHER_DAY_RANGE = 30;

/** Periods offered when the provider has no agenda, in São Paulo time. */
export const PERIOD_HOURS = {
  manha: ['08:00', '12:00'],
  tarde: ['13:00', '17:00'],
  noite: ['18:00', '21:00'],
} as const;
export type DayPeriod = keyof typeof PERIOD_HOURS;
export const DAY_PERIODS = Object.keys(PERIOD_HOURS) as DayPeriod[];

/** The first day to look at: the day asked in the request, never before today. */
export const startDay = (wanted: string | null | undefined, today = todayInSaoPaulo()): string =>
  wanted && wanted > today ? wanted : today;

/** A period of a day as a booking period, or null when it has already started. */
export const periodOf = (day: string, period: DayPeriod, now = Date.now()): Period | null => {
  const [from, to] = PERIOD_HOURS[period];
  const start = saoPauloDateTime(day, from);
  const end = saoPauloDateTime(day, to);
  if (!start || !end || start.getTime() <= now) return null;
  return { start, end };
};

/** Whole days from one YYYY-MM-DD to another (calendar days, no time zone involved). */
const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** The days the person can pick under "Outro dia": from today until a month after the start day. */
export const dayChoices = (today: string, from: string = today, count = OTHER_DAY_RANGE): string[] =>
  Array.from({ length: Math.max(0, daysBetween(today, from)) + count }, (_, i) => addDays(today, i));

/**
 * The agenda answers 4-hour slots every 30 minutes (08:00, 08:30, 09:00…): keep only the ones that do not overlap a
 * slot already kept, so the choices are really different times.
 */
export const distinctSlots = (slots: readonly Period[], limit = Infinity): Period[] => {
  const kept: Period[] = [];
  for (const slot of [...slots].sort((a, b) => a.start.getTime() - b.start.getTime())) {
    if (kept.length >= limit) break;
    if (kept.every(k => slot.start.getTime() >= k.end.getTime() || slot.end.getTime() <= k.start.getTime())) kept.push(slot);
  }
  return kept;
};

/**
 * The first free slots of the provider from a day on, one week at a time (7 days asked together), stopping as soon
 * as there are enough. An empty answer means no free time in that range: no agenda, or an agenda already full. When
 * nothing was found and a day could not be read, it fails instead, so a lost connection never looks like no agenda.
 */
export const firstSlots = async (
  slotsOfDay: (day: string) => Promise<Period[]>,
  from: string,
  count = FIRST_SLOTS,
  days = SEARCH_DAYS,
): Promise<Period[]> => {
  const found: Period[] = [];
  const failures: unknown[] = [];
  for (let offset = 0; offset < days && found.length < count; offset += 7) {
    const week = Array.from({ length: Math.min(7, days - offset) }, (_, i) => addDays(from, offset + i));
    const answers = await Promise.all(week.map(day => slotsOfDay(day).catch(error => {
      failures.push(error);
      return [] as Period[];
    })));
    for (const slots of answers) found.push(...distinctSlots(slots));
  }
  if (found.length === 0 && failures.length > 0) throw failures[0];
  return found.slice(0, count);
};
