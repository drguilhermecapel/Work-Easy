import { currentMarket } from './market';

// Every date the user types or reads refers to the time of the market (praça), whatever the time zone
// of the device. The database counts weekly rules in this zone too. The functions take the zone as a
// parameter (plan FD-05); the São Paulo names stay as the names of the current market's zone.

export const APP_TIME_ZONE = currentMarket().timeZone;

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME = /^(\d{2}):(\d{2})(?::(\d{2}))?$/;

const partsFormatters = new Map<string, Intl.DateTimeFormat>();

const partsFormatter = (timeZone: string): Intl.DateTimeFormat => {
  let formatter = partsFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    partsFormatters.set(timeZone, formatter);
  }
  return formatter;
};

const wallClock = (instant: Date, timeZone: string): Record<string, number> => {
  const parts: Record<string, number> = {};
  for (const { type, value } of partsFormatter(timeZone).formatToParts(instant)) {
    if (type !== 'literal') parts[type] = Number(value);
  }
  return parts;
};

/** Offset of the zone from UTC at this instant, in milliseconds (e.g. -3 h for São Paulo). */
const offsetAt = (instant: Date, timeZone: string): number => {
  const p = wallClock(instant, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
};

/**
 * "2030-01-15" + "09:00" read as wall time in `timeZone` → the instant (a Date).
 * Uses the zone rules (Intl), so it stays right across daylight saving time.
 * Null for malformed input.
 */
export const zonedDateTime = (day: string, time: string, timeZone: string): Date | null => {
  const d = DAY.exec(day);
  const t = TIME.exec(time);
  if (!d || !t) return null;
  const [year, month, date] = [Number(d[1]), Number(d[2]), Number(d[3])];
  const [hour, minute, second] = [Number(t[1]), Number(t[2]), Number(t[3] ?? 0)];
  if (month < 1 || month > 12 || date < 1 || date > 31 || hour > 23 || minute > 59 || second > 59) return null;
  const guess = Date.UTC(year, month - 1, date, hour, minute, second);
  if (new Date(guess).getUTCDate() !== date) return null; // e.g. 2030-02-31
  // Two passes settle the offset also next to a zone transition
  let instant = guess - offsetAt(new Date(guess), timeZone);
  instant = guess - offsetAt(new Date(instant), timeZone);
  return new Date(instant);
};

/** The same, in the current market's zone (São Paulo today). */
export const saoPauloDateTime = (day: string, time: string): Date | null => zonedDateTime(day, time, APP_TIME_ZONE);

/** Today's date in `timeZone` as "YYYY-MM-DD". */
export const todayIn = (timeZone: string, now: Date = new Date()): string => {
  const p = wallClock(now, timeZone);
  return `${String(p.year).padStart(4, '0')}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
};

/** Today's date in the current market's zone as "YYYY-MM-DD" (for <input type="date" min>). */
export const todayInSaoPaulo = (now: Date = new Date()): string => todayIn(APP_TIME_ZONE, now);

/**
 * The last day a visitor can book: today in São Paulo plus `days` (the database answers no slots
 * after that, and book_direct refuses a period more than a year ahead).
 */
export const lastBookableDayInSaoPaulo = (now: Date = new Date(), days = 365): string => {
  const [year, month, day] = todayInSaoPaulo(now).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
};

/** True for a plain "YYYY-MM-DD" value (Postgres `date`), as opposed to a timestamp. */
export const isDateOnly = (value: string): boolean => DAY.test(value);

/**
 * Instant after which a value stops being valid: the end of the day in São
 * Paulo for a plain date ("valid until 20/10" includes the whole 20th), the
 * instant itself for a timestamp.
 */
export const validityEnd = (value: string): Date | null => {
  if (isDateOnly(value)) {
    const [year, month, date] = value.split('-').map(Number);
    const next = new Date(Date.UTC(year, month - 1, date + 1)).toISOString().slice(0, 10);
    return saoPauloDateTime(next, '00:00');
  }
  const instant = new Date(value);
  return Number.isNaN(instant.getTime()) ? null : instant;
};

/**
 * A date in the market's order and zone ("dd/mm/aaaa" in pt-BR); a plain date is shown as written,
 * never shifted by a time zone.
 */
export const formatDate = (value: string, timeZone: string, locale: string): string => {
  const d = DAY.exec(value);
  if (d) return new Date(Date.UTC(Number(d[1]), Number(d[2]) - 1, Number(d[3]))).toLocaleDateString(locale, { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' });
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return value;
  return instant.toLocaleDateString(locale, { timeZone, day: '2-digit', month: '2-digit', year: 'numeric' });
};

/** "dd/mm/aaaa" in the current market (São Paulo today). */
export const formatDateBR = (value: string): string => formatDate(value, APP_TIME_ZONE, currentMarket().locale);
