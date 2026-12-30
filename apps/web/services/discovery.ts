import { AppError, toAppError } from '../lib/errors';
import { formatTstzRange, parseTstzRange, type Period } from '../lib/tstzrange';
import { db, nullable, unwrapMaybe } from './client';
import type { PriceUnit } from '../catalog/types';

/** Registry states a public page may show (a rejected registry never reaches the page). */
export type PublicRegistryStatus = 'not_required' | 'informed' | 'confirmed';

/** One row of search_providers. Ratings are null when the occupation does not rank by rating. */
export interface ProviderSummary {
  provider_id: string;
  display_name: string;
  slug: string;
  bio: string | null;
  avatar_path: string | null;
  rating_avg: number | null;
  rating_count: number | null;
  price_min_cents: number | null;
  price_max_cents: number | null;
  unit: PriceUnit | null;
  registry_status: PublicRegistryStatus | null;
  // DD252. Absent while the database still has the search of before
  /** The searched service is their main one. */
  is_primary?: boolean;
  main_occupation?: string | null;
  /** Approved services besides the main one and the one searched. */
  other_occupations?: string[] | null;
  place_name?: string | null;
  /** Between the centres of the two places, never of an address; null without a place asked or without its position. */
  distance_km?: number | null;
}

/** Where to look (DD252): anywhere, only in one place, or so many km around it. */
export type SearchScope = 'any' | 'place' | 'radius';
export const RADIUS_OPTIONS_KM = [5, 10, 20, 50] as const;

export const SEARCH_PAGE_SIZE = 20;

export interface SearchProvidersInput {
  occupation: string;
  /** neighborhoods.id. With the scope 'any' it only orders: who is there comes first. */
  neighborhoodId?: string | null;
  scope?: SearchScope;
  /** Only with the scope 'radius'. */
  radiusKm?: number;
  limit?: number;
  offset?: number;
}

export const searchProviders = async (input: SearchProvidersInput): Promise<ProviderSummary[]> => {
  const data = unwrapMaybe<unknown>(
    await db().rpc('search_providers', {
      p_occupation: input.occupation,
      p_neighborhood: nullable(input.neighborhoodId || null),
      p_limit: input.limit ?? SEARCH_PAGE_SIZE,
      p_offset: input.offset ?? 0,
      // 'any' is what the database does by itself
      ...(input.scope && input.scope !== 'any' ? { p_scope: input.scope } : {}),
      ...(input.scope === 'radius' ? { p_radius_km: input.radiusKm } : {}),
    }),
  );
  return Array.isArray(data) ? (data as ProviderSummary[]) : [];
};

export interface PageOccupation {
  slug: string;
  name: string;
  is_primary: boolean;
  registry_name: string | null;
  registry_number: string | null;
  registry_uf: string | null;
  registry_status: PublicRegistryStatus;
  /** False when the occupation's rules do not allow public ratings. */
  rating_ranking: boolean;
}

export interface PageService {
  id: string;
  occupation_slug: string;
  title: string;
  description: string | null;
  price_min_cents: number;
  price_max_cents: number | null;
  unit: PriceUnit;
  duration_minutes: number | null;
  /** Confirmed at once (plan SC-11); false while the platform's switch is off. */
  instant_booking?: boolean;
}

export interface PageAvailability {
  weekday: number;
  /** "HH:MM:SS" */
  start_time: string;
  end_time: string;
}

export interface PageReview {
  rating: number;
  comment: string | null;
  occupation_slug: string;
  created_at: string;
}

export interface PageNeighborhood {
  id: string;
  name: string;
  slug: string;
  zone?: string | null;
}

export interface ProviderPage {
  provider: {
    id: string;
    display_name: string;
    slug: string;
    bio: string | null;
    avatar_path: string | null;
    base_neighborhood: PageNeighborhood | null;
  };
  occupations: PageOccupation[];
  neighborhoods: PageNeighborhood[];
  services: PageService[];
  availability: PageAvailability[];
  reviews: PageReview[];
}

const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

/** Public page of an approved provider, or null when the slug is unknown or the provider is not approved. */
export const getProviderPage = async (slug: string): Promise<ProviderPage | null> => {
  const data = unwrapMaybe<Record<string, unknown>>(await db().rpc('get_provider_page', { p_slug: slug }));
  if (!data || typeof data !== 'object' || !data.provider) return null;
  return {
    provider: data.provider as ProviderPage['provider'],
    occupations: list<PageOccupation>(data.occupations),
    neighborhoods: list<PageNeighborhood>(data.neighborhoods),
    services: list<PageService>(data.services),
    availability: list<PageAvailability>(data.availability),
    reviews: list<PageReview>(data.reviews),
  };
};

/** Free periods of a provider on a São Paulo calendar day ("YYYY-MM-DD"), earliest first. */
export const availableSlots = async (providerId: string, day: string, durationMinutes: number): Promise<Period[]> => {
  const data = unwrapMaybe<unknown>(
    await db().rpc('available_slots', { p_provider: providerId, p_day: day, p_duration_minutes: durationMinutes }),
  );
  return parseSlots(data);
};

/** One person who can be booked at once, with the closed price and up to 2 free hours (plan SC-11). */
export interface InstantOption {
  provider_id: string;
  display_name: string;
  slug: string;
  avatar_path: string | null;
  rating_avg: number | null;
  rating_count: number | null;
  service_id: string;
  title: string;
  price_cents: number;
  duration_minutes: number;
  slots: Period[];
}

/** How long before it starts a booking confirmed at once can be made (the database refuses less). */
export const INSTANT_LEAD_MS = 2 * 60 * 60 * 1000;

const parseSlots = (value: unknown): Period[] =>
  list<unknown>(value).flatMap(item => {
    const period = typeof item === 'string' ? parseTstzRange(item) : null;
    return period ? [period] : [];
  });

export const instantOptions = async (input: { occupation: string; neighborhoodId: string; day: string; period: string }): Promise<InstantOption[]> => {
  const data = unwrapMaybe<unknown>(
    await db().rpc('instant_options', { p_occupation: input.occupation, p_neighborhood: input.neighborhoodId, p_day: input.day, p_period: input.period }),
  );
  return list<InstantOption & { slots: unknown }>(data)
    .map(row => ({ ...row, slots: parseSlots(row.slots) }))
    .filter(row => row.slots.length > 0);
};

export interface DirectBooking {
  clientId: string;
  providerId: string;
  serviceId: string;
  period: Period;
  notes?: string;
}

export const NOTES_MAX = 2000;

/**
 * Asks for a booking in a free slot; the provider still has to accept it. With `instantPriceCents`, the price the
 * person saw, the booking is confirmed at once instead (plan SC-11), in a neighborhood the provider serves. Without it the
 * neighborhood is optional, and the provider reads it before accepting.
 * Returns the booking id.
 */
export const bookDirect = async (input: DirectBooking & { instantPriceCents?: number; neighborhoodId?: string }): Promise<string> => {
  const notes = input.notes?.trim() ?? '';
  if (notes.length > NOTES_MAX) throw new AppError('invalid_input');
  let range: string;
  try {
    range = formatTstzRange(input.period);
  } catch {
    throw new AppError('invalid_input');
  }
  try {
    const args = { p_provider: input.providerId, p_service: input.serviceId, p_period: range, p_notes: nullable(notes || null) };
    const data = unwrapMaybe<unknown>(
      input.instantPriceCents === undefined
        ? await db().rpc('book_direct', input.neighborhoodId ? { ...args, p_neighborhood: input.neighborhoodId } : args)
        : await db().rpc('book_instant', { ...args, p_price_cents: input.instantPriceCents, p_neighborhood: input.neighborhoodId ?? '' }),
    );
    if (typeof data !== 'string') throw new AppError('server_error');
    return data;
  } catch (err) {
    // booking_limit (too many open requests) and slot_unavailable come translated by lib/errors
    const error = toAppError(err);
    if (error.code === 'slot_unavailable' || error.code === 'booking_limit') {
      // The answer to the first tap may have been lost: whoever took the hour is then this same person
      const { data, error: unread } = await db().from('bookings').select('id, notes')
        .eq('client_id', input.clientId).eq('provider_id', input.providerId).eq('service_id', input.serviceId).eq('period', range)
        .in('status', ['requested', 'accepted', 'paid']).maybeSingle();
      if (data) {
        // The note may have been written after that tap
        const { error: unsaved } = notes && notes !== data.notes ? await db().from('bookings').update({ notes }).eq('id', data.id) : { error: null };
        if (unsaved) throw toAppError(unsaved);
        return data.id;
      }
      // Not known yet: the same tap finds out, and another hour would be a second booking
      if (unread) throw toAppError(unread);
    }
    throw error;
  }
};
