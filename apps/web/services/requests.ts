import { ACCEPT_REFUSED_MESSAGE, AppError, toAppError } from '../lib/errors';
import { formatTstzRange, type Period } from '../lib/tstzrange';
import { asRequestCall, type RequestCall } from './callNow';
import { db, unwrap, unwrapMaybe } from './client';
import type { ProposalRow, RequestInsert, RequestRow } from './types';

export interface NewRequest {
  clientId: string;
  requestId?: string;
  occupationSlug: string;
  neighborhoodId: string;
  description: string;
  preferredDates?: string;
  urgent?: boolean;
  /** Plan SC-05: the day wanted (YYYY-MM-DD) and the period of that day. */
  wantedDay?: string | null;
  wantedPeriod?: WantedPeriod | null;
}

export const WANTED_PERIODS = ['manha', 'tarde', 'noite', 'qualquer'] as const;
export type WantedPeriod = (typeof WANTED_PERIODS)[number];

/** Same bounds as the database check on requests.description. */
export const DESCRIPTION_MIN = 10;
export const DESCRIPTION_MAX = 2000;

const REQUEST_COLUMNS =
  'id, client_id, occupation_slug, neighborhood_id, description, preferred_dates, urgent, wanted_day, wanted_period, status, expires_at, created_at';
const PROPOSAL_COLUMNS = 'id, request_id, provider_id, price_cents, message, valid_until, available_from, status, created_at';

const nextId = (id: string) => (id.endsWith('f') ? undefined : id.slice(0, -1) + (parseInt(id.slice(-1), 16) + 1).toString(16));

export const createRequest = async (input: NewRequest): Promise<RequestRow> => {
  const description = input.description.trim();
  if (description.length < DESCRIPTION_MIN || description.length > DESCRIPTION_MAX) throw new AppError('invalid_input');
  const row: RequestInsert = {
    ...(input.requestId ? { id: input.requestId } : {}),
    client_id: input.clientId,
    occupation_slug: input.occupationSlug,
    neighborhood_id: input.neighborhoodId,
    description,
    preferred_dates: input.preferredDates?.trim() || null,
    urgent: input.urgent ?? false,
    ...(input.wantedDay ? { wanted_day: input.wantedDay } : {}),
    ...(input.wantedPeriod ? { wanted_period: input.wantedPeriod } : {}),
  };
  const client = db();
  const result = await client.from('requests').insert(row).select(REQUEST_COLUMNS).single();
  if (result.error && input.requestId) {
    // A previous insert may have committed without a response. A retry may hit
    // either the primary key or a rule checked before insertion, such as the daily limit.
    const previous = await client.from('requests')
      .select(REQUEST_COLUMNS)
      .eq('id', input.requestId)
      .eq('client_id', input.clientId)
      .maybeSingle();
    // A call for now may have been accepted before its answer got here: that is still the one asked for
    if (previous.data?.status === 'open' || (input.urgent && previous.data?.status === 'matched')) return previous.data;
    // That one has ended (canceled in "Meus serviços", say): the same answers sent again are a new request
    // (always the same next id, so that a retry finds that one too)
    if (previous.data) return createRequest({ ...input, requestId: nextId(input.requestId) });
    if (previous.error) throw toAppError(previous.error);
  }
  return unwrap<RequestRow>(result);
};

/**
 * Puts the account on the waiting list of a neighborhood the pilot does not serve yet. Asking
 * twice for the same neighborhood and service is the same entry: the unique key refuses the
 * repeat (23505) and that counts as done.
 */
export const joinWaitlist = async (input: { userId: string; neighborhoodId: string; occupationSlug: string | null }): Promise<void> => {
  const { error } = await db()
    .from('waitlist_entries')
    .insert({ user_id: input.userId, neighborhood_id: input.neighborhoodId, occupation_slug: input.occupationSlug });
  if (error && (error as { code?: string }).code !== '23505') throw toAppError(error);
};

/** The signed-in client's requests (RLS returns only theirs), newest first. */
export const listMyRequests = async (): Promise<RequestRow[]> =>
  unwrap<RequestRow[]>(await db().from('requests').select(REQUEST_COLUMNS).order('created_at', { ascending: false }));

/** The account's requests for a list: the service, the day wanted and the status, without descriptions or contact details. */
export const listMyRequestSummaries = async (clientId: string) =>
  unwrap<Array<Pick<RequestRow, 'id' | 'occupation_slug' | 'status' | 'created_at' | 'wanted_day' | 'wanted_period'>>>(
    await db().from('requests').select('id, occupation_slug, status, created_at, wanted_day, wanted_period')
      .eq('client_id', clientId).order('created_at', { ascending: false }),
  );

export const getRequest = async (id: string): Promise<RequestRow> => {
  const row = unwrapMaybe<RequestRow>(await db().from('requests').select(REQUEST_COLUMNS).eq('id', id).maybeSingle());
  if (!row) throw new AppError('not_found');
  return row;
};

export interface ProposalWithProvider extends ProposalRow {
  /** Null when the provider's public name is not readable by this user. */
  provider_name: string | null;
  provider_slug: string | null;
}

/** Proposals received for a request, with the provider's public name when RLS allows it. */
export const listProposals = async (requestId: string): Promise<ProposalWithProvider[]> => {
  const proposals = unwrap<ProposalRow[]>(
    await db().from('proposals').select(PROPOSAL_COLUMNS).eq('request_id', requestId).order('created_at', { ascending: true }),
  );
  const ids = [...new Set(proposals.map(p => p.provider_id))];
  const names = new Map<string, { display_name: string; slug: string }>();
  if (ids.length > 0) {
    // A separate read: if RLS hides providers, the list still loads without names
    const { data } = await db().from('providers').select('id, display_name, slug').in('id', ids);
    for (const p of (data ?? []) as Array<{ id: string; display_name: string; slug: string }>) names.set(p.id, p);
  }
  return proposals.map(p => ({
    ...p,
    provider_name: names.get(p.provider_id)?.display_name ?? null,
    provider_slug: names.get(p.provider_id)?.slug ?? null,
  }));
};

/** The answers to several requests at once, only to count them; one the professional took back is not an answer. */
export const listAnswers = async (requestIds: string[]) =>
  requestIds.length === 0
    ? []
    : unwrap<Array<Pick<ProposalRow, 'request_id' | 'valid_until'>>>(
        await db().from('proposals').select('request_id, valid_until').in('request_id', requestIds).in('status', ['sent', 'accepted']),
      );

/**
 * Accepts a proposal for the chosen period: the database declines the others,
 * marks the request matched and creates the booking. Returns the booking id
 * when the function returns it.
 */
export const acceptProposal = async (proposalId: string, period: Period): Promise<string | null> => {
  let range: string;
  try {
    range = formatTstzRange(period);
  } catch {
    throw new AppError('invalid_input');
  }
  try {
    const data = unwrapMaybe<unknown>(await db().rpc('accept_proposal', { p_proposal: proposalId, p_period: range }));
    return typeof data === 'string' ? data : null;
  } catch (err) {
    // The labor lock is refused with the same sentence as any acceptance: it does not reveal what it compared
    const error = toAppError(err);
    if (error.code === 'labor_lock') throw new AppError('labor_lock', { cause: err, detail: error.detail, message: ACCEPT_REFUSED_MESSAGE });
    throw error;
  }
};

/** Plan SC-06: what the owner sees while waiting (public.request_live_status). */
export interface RequestLiveStatus {
  status: RequestRow['status'];
  expires_at: string;
  /** Providers told about the request (first notice and second waves). */
  notified: number;
  /** Proposals sent or accepted. */
  proposals: number;
  /** Whether anyone can answer, never how many. */
  eligible: 'none' | 'few' | 'many';
  /** From when a second wave may be asked. */
  renotify_after: string;
  /** Plan SC-12: the call made for this request, or null. */
  call: RequestCall | null;
}

const ELIGIBLE = ['none', 'few', 'many'] as const;

const asLiveStatus = (raw: unknown): RequestLiveStatus => {
  const value = (raw ?? {}) as Record<string, unknown>;
  const eligible = ELIGIBLE.find(band => band === value.eligible) ?? 'many';
  return {
    status: value.status as RequestRow['status'],
    expires_at: String(value.expires_at ?? ''),
    notified: Number(value.notified ?? 0) || 0,
    proposals: Number(value.proposals ?? 0) || 0,
    eligible,
    renotify_after: String(value.renotify_after ?? ''),
    call: asRequestCall(value.call),
  };
};

export const getRequestLiveStatus = async (requestId: string): Promise<RequestLiveStatus> =>
  asLiveStatus(unwrapMaybe<unknown>(await db().rpc('request_live_status', { p_request: requestId })));

/** Second wave of notices; returns how many providers were told now. At most once a day, after the first day. */
export const renotifyRequest = async (requestId: string): Promise<number> =>
  Number(unwrapMaybe<unknown>(await db().rpc('renotify_request', { p_request: requestId })) ?? 0) || 0;

/** What the card of someone who answered shows (public.request_responders). */
export interface Responder {
  provider_id: string;
  first_name: string;
  neighborhood: string | null;
  approved_at: string | null;
  registry_confirmed: boolean;
  background_checked_at: string | null;
  rating_avg: number | null;
  rating_count: number;
}

export const listResponders = async (requestId: string): Promise<Responder[]> =>
  unwrap<Responder[]>(await db().rpc('request_responders', { p_request: requestId }));

/** The owner cancels an open request (requests_update_own and private.guard_request allow it). */
export const cancelRequest = async (requestId: string): Promise<void> => {
  unwrapMaybe(await db().from('requests').update({ status: 'canceled' }).eq('id', requestId).select('id').maybeSingle());
};

export interface RequestChanges {
  description?: string;
  urgent?: boolean;
  wantedDay?: string | null;
  wantedPeriod?: WantedPeriod | null;
  preferredDates?: string | null;
}

/** The owner edits an open request. The description is locked once a proposal arrived (guard_request). */
export const updateRequest = async (requestId: string, changes: RequestChanges): Promise<RequestRow> => {
  const row: Partial<Pick<RequestRow, 'description' | 'urgent' | 'wanted_day' | 'wanted_period' | 'preferred_dates'>> = {};
  if (changes.description !== undefined) {
    const description = changes.description.trim();
    if (description.length < DESCRIPTION_MIN || description.length > DESCRIPTION_MAX) throw new AppError('invalid_input');
    row.description = description;
  }
  if (changes.urgent !== undefined) row.urgent = changes.urgent;
  if (changes.wantedDay !== undefined) row.wanted_day = changes.wantedDay;
  if (changes.wantedPeriod !== undefined) row.wanted_period = changes.wantedPeriod;
  if (changes.preferredDates !== undefined) row.preferred_dates = changes.preferredDates?.trim() || null;
  const updated = unwrapMaybe<RequestRow>(
    await db().from('requests').update(row).eq('id', requestId).select(REQUEST_COLUMNS).maybeSingle(),
  );
  if (!updated) throw new AppError('not_found');
  return updated;
};
