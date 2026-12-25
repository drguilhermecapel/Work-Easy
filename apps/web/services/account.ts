import { loadPublicSettings } from '../config/features';
import { CONSENT_VERSIONS } from '../config/legal';
import { AppError } from '../lib/errors';
import { toE164BR } from '../lib/phone';
import { db, invokeFunction, unwrap, unwrapMaybe } from './client';
import type { ConsentPurpose, ConsentRow, ProfileRow, ProfileUpdate, ProviderRow } from './types';

const PROFILE_COLUMNS = 'id, full_name, phone, role, city, deleted_at, created_at';
const PROVIDER_COLUMNS =
  'id, display_name, slug, bio, avatar_path, status, plan, base_neighborhood_id, accepts_platform_requests, created_at';

export const getProfile = async (userId: string): Promise<ProfileRow | null> =>
  unwrapMaybe<ProfileRow>(await db().from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle());

/**
 * Updates name, phone and city. Role is never sent: it changes only through become_provider().
 * The phone is stored in E.164 (+55...), the format WhatsApp and SMS notifications need.
 */
export const updateProfile = async (userId: string, changes: ProfileUpdate): Promise<ProfileRow> => {
  const row: ProfileUpdate = {};
  if (changes.full_name !== undefined) row.full_name = changes.full_name?.trim() || null;
  if (changes.phone !== undefined) {
    const typed = changes.phone?.trim() ?? '';
    const phone = typed ? toE164BR(typed) : null;
    if (typed && !phone) throw new AppError('invalid_phone');
    row.phone = phone;
  }
  if (changes.city !== undefined) row.city = changes.city?.trim() || null;
  return unwrap<ProfileRow>(await db().from('profiles').update(row).eq('id', userId).select(PROFILE_COLUMNS).single());
};

/** The provider record of this user, or null for clients. */
export const getMyProvider = async (userId: string): Promise<ProviderRow | null> =>
  unwrapMaybe<ProviderRow>(await db().from('providers').select(PROVIDER_COLUMNS).eq('id', userId).maybeSingle());

export const fetchIsAdmin = async (): Promise<boolean> => {
  const data = unwrapMaybe<unknown>(await db().rpc('is_admin'));
  return data === true;
};

/**
 * Whether the care line appears in this account's menu (docs/DECISOES.md, D12: the line is not
 * advertised before its prerequisites). True when the owner opened it (care_line_open), or when the
 * account is already in it (care_access(): a family with a house, or a caregiver that was offered a
 * shift). The
 * routes stay reachable by link, which is how the concierge operation invites a family; the
 * database decides what each account reads and writes either way.
 */
export const fetchCareAccess = async (): Promise<boolean> => {
  if ((await loadPublicSettings()).careLineOpen) return true;
  return unwrapMaybe<unknown>(await db().rpc('care_access')) === true;
};

/** Consent history, newest first. */
export const listConsents = async (userId: string): Promise<ConsentRow[]> =>
  unwrap<ConsentRow[]>(
    await db()
      .from('consents')
      .select('id, user_id, purpose, version, granted, at')
      .eq('user_id', userId)
      .order('at', { ascending: false }),
  );

/**
 * Appends a consent decision (the table is insert-only: history, never update).
 * user_id is not sent: the table grants insert only on (purpose, version, granted)
 * and fills user_id with auth.uid(), so sending it fails with permission denied.
 * A decision equal to the latest one of that purpose and version adds no row (the database
 * skips it, migration 20261110100006): the call still succeeds and returns null.
 */
export const recordConsent = async (
  _userId: string,
  purpose: ConsentPurpose,
  granted: boolean,
  version: string = CONSENT_VERSIONS[purpose],
): Promise<ConsentRow | null> =>
  unwrapMaybe<ConsentRow>(
    await db()
      .from('consents')
      .insert({ purpose, granted, version })
      .select('id, user_id, purpose, version, granted, at')
      .maybeSingle(),
  );

/**
 * Withdraws the background-check consent in one call: the decision is recorded and the
 * provider's background-check files are marked for deletion (withdraw_background_check).
 * Returns how many files were marked.
 */
export const withdrawBackgroundCheck = async (version: string = CONSENT_VERSIONS.background_check): Promise<number> =>
  unwrap<number>(await db().rpc('withdraw_background_check', { p_version: version }));

/** Latest decision per purpose, from a newest-first history. */
export const latestConsents = (history: ConsentRow[]): Partial<Record<ConsentPurpose, ConsentRow>> => {
  const latest: Partial<Record<ConsentPurpose, ConsentRow>> = {};
  for (const row of history) latest[row.purpose] ??= row;
  return latest;
};

/**
 * Consents every account needs, in their current version, before using the platform. The age declaration is one of
 * them: an account that never made it is asked for it on its next sign-in (TermsGate).
 */
export const REQUIRED_CONSENTS = ['terms', 'privacy', 'age_declaration'] as const satisfies readonly ConsentPurpose[];

/** Required purposes not accepted in their current version (empty = all accepted). */
export const missingRequiredConsents = (
  latest: Partial<Record<ConsentPurpose, ConsentRow>>,
): Array<(typeof REQUIRED_CONSENTS)[number]> =>
  REQUIRED_CONSENTS.filter(purpose => {
    const current = latest[purpose];
    return !current || !current.granted || current.version !== CONSENT_VERSIONS[purpose];
  });

/** Reads the history and tells which required consents are missing. */
export const fetchMissingRequiredConsents = async (userId: string) => missingRequiredConsents(latestConsents(await listConsents(userId)));

/** The same, and whether the person had already accepted an earlier edition of the terms or of the policy. */
export const fetchConsentGaps = async (userId: string) => {
  const latest = latestConsents(await listConsents(userId));
  const missing = missingRequiredConsents(latest);
  return { missing, renewed: missing.some(purpose => purpose !== 'age_declaration' && latest[purpose]?.granted) };
};

/**
 * Records acceptance of the current texts of the missing required consents. The age declaration is recorded only
 * when the person makes it (`ageDeclared`): it is never assumed for them.
 */
export const acceptCurrentTerms = async (userId: string, options: { ageDeclared?: boolean } = {}): Promise<void> => {
  for (const purpose of await fetchMissingRequiredConsents(userId)) {
    if (purpose === 'age_declaration' && options.ageDeclared !== true) continue;
    await recordConsent(userId, purpose, true);
  }
};

/** All data the platform holds about the user (Edge Function account-export). */
export const exportMyData = async (): Promise<unknown> => invokeFunction<unknown>('account-export');

/** The exact word the user must type to delete the account. */
export const DELETE_CONFIRMATION = 'EXCLUIR';

/**
 * Deletes the account (Edge Function account-delete): personal data is erased;
 * payments and bookings stay anonymized for tax law. The caller signs out after.
 */
export const deleteMyAccount = async (confirmation: string): Promise<void> => {
  if (confirmation !== DELETE_CONFIRMATION) throw new AppError('invalid_input');
  await invokeFunction<unknown>('account-delete', { confirm: confirmation });
};
