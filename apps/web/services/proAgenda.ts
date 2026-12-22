import { features } from '../config/features';
import { AppError } from '../lib/errors';
import { formatTstzRange, parseTstzRange, type Period } from '../lib/tstzrange';
import { saoPauloDateTime } from '../lib/timezone';
import type { Tables } from '../lib/database.types';
import { voidOpenCharges } from './bookings';
import { db, nullable, unwrap, unwrapMaybe } from './client';
import { guard } from './proErrors';
import { addDays, dayOf, overlaps, periodForDuration, shortTime, timeOf, toPeriod, weekdayOf } from './proFormat';

export type AvailabilityRow = Pick<Tables<'availability'>, 'id' | 'weekday' | 'start_time' | 'end_time'>;

export interface TimeOffEntry {
  id: string;
  period: Period;
}

export type BookingStatus = Tables<'bookings'>['status'];

export interface BookingRow {
  id: string;
  client_id: string | null;
  provider_client_id: string | null;
  occupation_slug: string;
  period: string;
  price_cents: number;
  status: BookingStatus;
  origin: 'platform' | 'own';
  platform_fee_cents: number;
  notes: string | null;
  canceled_reason: string | null;
  created_at: string;
}

/** A booking with its parsed period and the client's name, when readable. */
export interface BookingView extends Omit<BookingRow, 'period'> {
  period: Period;
  clientName: string | null;
}

// Keep the states that occupy the provider's booking calendar in sync with bookings_no_overlap.
const HELD_BOOKINGS: BookingStatus[] = ['requested', 'accepted', 'paid', 'in_progress'];

export function hasCalendarConflict(
  bookings: BookingView[],
  timeOff: TimeOffEntry[],
  period: Period,
  exceptBookingId?: string,
): boolean {
  return bookings.some(booking =>
    booking.id !== exceptBookingId && HELD_BOOKINGS.includes(booking.status) && overlaps(booking.period, period),
  ) || timeOff.some(entry => overlaps(entry.period, period));
}

export const REPEAT_INTERVALS = [
  { days: 7, label: 'Toda semana' },
  { days: 14, label: 'A cada duas semanas' },
  { days: 28, label: 'A cada quatro semanas' },
] as const;

export type RepeatInterval = (typeof REPEAT_INTERVALS)[number]['days'];

export function recurringBookingOptions(
  reference: Period,
  interval: RepeatInterval,
  now: Date,
  calendar: { bookings: BookingView[]; timeOff: TimeOffEntry[]; availability: AvailabilityRow[] },
) {
  const anchor = dayOf(reference.start);
  const elapsedDays = (Date.parse(dayOf(now)) - Date.parse(anchor)) / 86_400_000;
  const firstOccurrence = Math.max(1, Math.ceil(elapsedDays / interval));
  const start = timeOf(reference.start);
  const duration = (reference.end.getTime() - reference.start.getTime()) / 60_000;

  return Array.from({ length: 4 }, (_, offset) => addDays(anchor, (firstOccurrence + offset) * interval))
    .flatMap(day => {
      const suggestion = periodForDuration(day, start, duration);
      if (!suggestion || suggestion.period.start <= now) return [];
      const end = suggestion.endTime;
      const outsideAvailability = calendar.availability.length > 0 && !calendar.availability.some(window =>
        window.weekday === weekdayOf(day) && shortTime(window.start_time) <= start && end <= shortTime(window.end_time),
      );
      const conflict = hasCalendarConflict(calendar.bookings, calendar.timeOff, suggestion.period);
      const unavailable = conflict ? 'Conflito com atendimento ou folga' : outsideAvailability ? 'Fora da disponibilidade cadastrada' : null;
      return [{ day, start, end, period: suggestion.period, unavailable }];
    })
    .slice(0, 3);
}

const BOOKING_COLUMNS =
  'id, client_id, provider_client_id, occupation_slug, period, price_cents, status, origin, platform_fee_cents, notes, canceled_reason, created_at';

// ---- Weekly availability ------------------------------------------------------

export const listAvailability = (providerId: string): Promise<AvailabilityRow[]> =>
  guard(async () =>
    unwrap<AvailabilityRow[]>(
      await db().from('availability').select('id, weekday, start_time, end_time').eq('provider_id', providerId).order('weekday', { ascending: true }),
    ).map(row => ({ ...row, start_time: shortTime(row.start_time), end_time: shortTime(row.end_time) })),
  );

/** Weekly window in São Paulo time ("HH:MM"); weekday 0 is Sunday. */
export const addAvailability = (input: { providerId: string; weekday: number; start: string; end: string }): Promise<void> =>
  guard(async () => {
    if (!Number.isInteger(input.weekday) || input.weekday < 0 || input.weekday > 6) throw new AppError('invalid_input');
    if (!/^\d{2}:\d{2}$/.test(input.start) || !/^\d{2}:\d{2}$/.test(input.end)) {
      throw new AppError('invalid_input', { message: 'Informe o horário de início e de término.' });
    }
    if (input.start >= input.end) throw new AppError('invalid_input', { message: 'O horário de término precisa ser depois do início.' });
    unwrapMaybe<unknown>(
      await db().from('availability').insert({ provider_id: input.providerId, weekday: input.weekday, start_time: input.start, end_time: input.end }),
    );
  });

/**
 * Makes the week be one same window on the given days (plan QT-10). What is already so stays; the rest leaves before
 * the new windows come in, because the database refuses overlaps, and goes back if they are refused.
 */
export const setWeeklyHours = (input: { providerId: string; weekdays: readonly number[]; start: string; end: string }): Promise<void> =>
  guard(async () => {
    const current = await listAvailability(input.providerId);
    const wanted = (row: AvailabilityRow) => input.weekdays.includes(row.weekday) && row.start_time === input.start && row.end_time === input.end;
    const leaving = current.filter(row => !wanted(row));
    const missing = input.weekdays.filter(day => !current.some(row => row.weekday === day && wanted(row)));
    const insert = async (rows: Pick<AvailabilityRow, 'weekday' | 'start_time' | 'end_time'>[]) =>
      unwrapMaybe<unknown>(await db().from('availability').insert(rows.map(({ weekday, start_time, end_time }) => ({ provider_id: input.providerId, weekday, start_time, end_time }))));
    if (leaving.length > 0) unwrapMaybe<unknown>(await db().from('availability').delete().in('id', leaving.map(row => row.id)));
    if (missing.length === 0) return;
    try {
      await insert(missing.map(weekday => ({ weekday, start_time: input.start, end_time: input.end })));
    } catch (error) {
      if (leaving.length > 0) await insert(leaving).catch(() => undefined);
      throw error;
    }
  });

export const removeAvailability = (id: string): Promise<void> =>
  guard(async () => {
    unwrapMaybe<unknown>(await db().from('availability').delete().eq('id', id));
  });

// ---- Time off -----------------------------------------------------------------

export const listTimeOff = (providerId: string): Promise<TimeOffEntry[]> =>
  guard(async () => {
    const rows = unwrap<Array<{ id: string; period: string }>>(
      await db().from('time_off').select('id, period').eq('provider_id', providerId).order('created_at', { ascending: true }),
    );
    return rows.flatMap(row => {
      const period = parseTstzRange(row.period);
      return period ? [{ id: row.id, period }] : [];
    });
  });

/** Whole days off, from the first day to the last (both included), in São Paulo time. */
export const addTimeOff = (input: { providerId: string; fromDay: string; toDay: string }): Promise<void> =>
  guard(async () => {
    const start = saoPauloDateTime(input.fromDay, '00:00');
    const end = saoPauloDateTime(addDays(input.toDay, 1), '00:00');
    if (!start || !end) throw new AppError('invalid_input', { message: 'Informe o primeiro e o último dia da folga.' });
    if (end.getTime() <= start.getTime()) throw new AppError('invalid_input', { message: 'O último dia não pode ser antes do primeiro.' });
    unwrapMaybe<unknown>(await db().from('time_off').insert({ provider_id: input.providerId, period: formatTstzRange({ start, end }) }));
  });

export const removeTimeOff = (id: string): Promise<void> =>
  guard(async () => {
    unwrapMaybe<unknown>(await db().from('time_off').delete().eq('id', id));
  });

// ---- Bookings -----------------------------------------------------------------

/** Names of platform clients, when the database lets this provider read them. */
const platformClientNames = async (ids: string[]): Promise<Map<string, string>> => {
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  try {
    const { data } = await db().from('profiles').select('id, full_name').in('id', ids);
    for (const row of (data ?? []) as Array<{ id: string; full_name: string | null }>) {
      if (row.full_name) names.set(row.id, row.full_name);
    }
  } catch {
    // Without names the list still works
  }
  return names;
};

/** The provider's bookings (all, or in one status), soonest first, with each client's name from the CRM (or the profile for platform clients). */
export const listMyBookings = (providerId: string, status?: BookingStatus): Promise<BookingView[]> =>
  guard(async () => {
    const mine = db().from('bookings').select(BOOKING_COLUMNS).eq('provider_id', providerId);
    const rows = unwrap<BookingRow[]>(
      await (status ? mine.eq('status', status) : mine).order('created_at', { ascending: false }).limit(500),
    );
    const crmIds = [...new Set(rows.map(row => row.provider_client_id).filter((id): id is string => Boolean(id)))];
    const crm = new Map<string, string>();
    if (crmIds.length > 0) {
      const { data } = await db().from('provider_clients').select('id, name').eq('provider_id', providerId).in('id', crmIds);
      for (const row of (data ?? []) as Array<{ id: string; name: string }>) crm.set(row.id, row.name);
    }
    const accountIds = [...new Set(rows.filter(row => !row.provider_client_id && row.client_id).map(row => row.client_id as string))];
    const accounts = await platformClientNames(accountIds);
    return rows
      .flatMap(row => {
        const period = parseTstzRange(row.period);
        if (!period) return [];
        const clientName =
          (row.provider_client_id ? crm.get(row.provider_client_id) : undefined) ?? (row.client_id ? accounts.get(row.client_id) : undefined) ?? null;
        return [{ ...row, period, clientName }];
      })
      .sort((a, b) => a.period.start.getTime() - b.period.start.getTime());
  });

export interface NewOwnBooking {
  providerClientId: string;
  occupationSlug: string;
  day: string;
  start: string;
  end: string;
  priceCents: number;
  notes?: string;
}

/** The provider's own appointment with a CRM client: no commission, but the weekly labor rule still applies. */
export const createOwnBooking = (input: NewOwnBooking): Promise<string | null> =>
  guard(async () => {
    if (!input.providerClientId) throw new AppError('invalid_input', { message: 'Escolha o cliente.' });
    if (!input.occupationSlug) throw new AppError('invalid_input', { message: 'Escolha a ocupação do atendimento.' });
    if (!Number.isSafeInteger(input.priceCents) || input.priceCents < 0) {
      throw new AppError('invalid_input', { message: 'Informe o valor combinado.' });
    }
    const period = toPeriod(input.day, input.start, input.end);
    const data = unwrapMaybe<unknown>(
      await db().rpc('create_own_booking', {
        p_provider_client: input.providerClientId,
        p_occupation: input.occupationSlug,
        p_period: formatTstzRange(period),
        p_price_cents: input.priceCents,
        p_notes: nullable(input.notes?.trim() || null),
      }),
    );
    return typeof data === 'string' ? data : null;
  });

export const rescheduleOwnBooking = (bookingId: string, expectedPeriod: Period, period: Period): Promise<string> =>
  guard(async () => unwrap<string>(await db().rpc('reschedule_own_booking', {
    p_booking: bookingId,
    p_expected_period: formatTstzRange(expectedPeriod),
    p_period: formatTstzRange(period),
    p_client_confirmed: true,
  })));

/**
 * The only way to change a booking's status (the database checks who may do which move).
 * A cancellation is followed by the cancellation of the open charge (`from`: the status before;
 * a booking that was only requested never had one). Returns a warning to show, or null.
 */
export const transitionBooking = (bookingId: string, to: BookingStatus, reason?: string, from?: BookingStatus): Promise<string | null> =>
  guard(async () => {
    unwrapMaybe<unknown>(await db().rpc('transition_booking', { p_booking: bookingId, p_to: to, p_reason: nullable(reason?.trim() || null) }));
    return to === 'canceled' && from !== 'requested' ? voidOpenCharges(bookingId) : null;
  });

// ---- Review link ----------------------------------------------------------------

/** Statuses of a finished job: the client's review form opens for these (and only once the job was paid in the app). */
export const FINISHED_STATUSES: BookingStatus[] = ['completed', 'released'];

/**
 * Page where the client finds the review form of a booking (/atendimentos/:id). It is behind login and
 * the database shows a booking only to its two parties, so the link is useless to anyone else.
 */
export const reviewUrl = (bookingId: string): string => {
  const base = features.siteUrl ?? (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}/atendimentos/${bookingId}`;
};

export const reviewShareText = (clientName: string | null, url: string): string =>
  `${clientName ? `Olá, ${clientName}!` : 'Olá!'} Foi um prazer atender você. Se puder, conte como foi no WorkEasy: ${url}`;

/** wa.me link with the text ready and no number (the provider picks the chat); the platform sends nothing. */
export const reviewWhatsAppUrl = (bookingId: string, clientName: string | null): string =>
  `https://wa.me/?text=${encodeURIComponent(reviewShareText(clientName, reviewUrl(bookingId)))}`;

/** Slugs whose policy allows public ratings (occupation_policies.rating_ranking). Unknown or unreadable counts as not allowed. */
export const listRatingAllowedSlugs = async (slugs: string[]): Promise<Set<string>> => {
  const wanted = [...new Set(slugs)];
  const allowed = new Set<string>();
  if (wanted.length === 0) return allowed;
  try {
    const { data } = await db().from('occupation_policies').select('occupation_slug, rating_ranking').in('occupation_slug', wanted);
    for (const row of (data ?? []) as Array<{ occupation_slug: string; rating_ranking: boolean | null }>) {
      if (row.rating_ranking === true) allowed.add(row.occupation_slug);
    }
  } catch {
    // Without the policy no review link is offered
  }
  return allowed;
};
