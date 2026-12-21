import { ACCEPT_REFUSED_MESSAGE, AppError, toAppError } from '../lib/errors';
import { formatTstzRange, type Period } from '../lib/tstzrange';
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
  'id, client_id, occupation_slug, neighborhood_id, description, preferred_dates, urgent, status, expires_at, created_at';
const PROPOSAL_COLUMNS = 'id, request_id, provider_id, price_cents, message, valid_until, available_from, status, created_at';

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
    if (!previous.error && previous.data) return previous.data;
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

/** A selection list for the account's project, without descriptions or contact details. */
export const listMyRequestSummaries = async (clientId: string) =>
  unwrap<Array<Pick<RequestRow, 'id' | 'occupation_slug' | 'status' | 'created_at'>>>(
    await db().from('requests').select('id, occupation_slug, status, created_at')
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
