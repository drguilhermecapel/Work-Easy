// Every failure the screens show goes through AppError, so the user always
// reads a sentence in pt-BR and never a raw database or network message.

/** Codes raised by database functions and triggers (docs/ARQUITETURA.md, "Erros do banco"). */
export const DATABASE_ERROR_CODES = [
  'labor_lock',
  'proposal_limit',
  'request_not_open',
  'not_allowed',
  'invalid_transition',
  'slot_unavailable',
  'booking_period_changed',
  'booking_reschedule_busy',
  'booking_reschedule_linked',
  'ride_work_area_frozen',
  'registry_required',
  'service_retired',
  'too_many_services',
  'documents_missing',
  'terms_required',
  'review_not_allowed',
  'quote_expired',
  'quote_total_changed',
  'unit_not_allowed',
  'quote_items_invalid',
  'slug_taken',
  'checkin_window',
  'booking_limit',
  'price_changed',
  'request_limit',
  'availability_limit',
  'availability_overlap',
  'offer_limit',
  'free_proposal_limit',
  'shift_too_long',
  'offer_declined',
  'household_has_shifts',
  'report_limit',
  'block_limit',
  'waitlist_limit',
  'client_has_history',
  'cpf_cnpj_invalid',
  'quote_daily_limit',
  'data_request_limit',
  'request_daily_limit',
  'consent_daily_limit',
  'storage_not_empty',
  'service_split_unavailable',
  'service_split_method',
  'service_split_review',
  'service_commission_only',
  'invalid_ride_evidence',
  'ride_scope_expired',
  'ride_service_changed',
  'ride_driver_expired',
  'ride_pin_required',
  'ride_pin_unavailable',
  'ride_pin_wait',
  'ride_identity_verification_required',
  'ride_recording_notice_required',
  'ride_media_disabled',
  'ride_assistance_requote',
  'ride_already_rated',
  'ride_pair_unavailable',
  'ride_urgent_support_overdue',
  'ride_support_closed',
  'ride_support_off_duty',
  'ride_support_claimed',
  'ride_support_not_owner',
  'ride_support_unstaffed',
  'ride_resolution_proof_required',
  'benefit_unavailable',
  'share_code_unavailable',
  'ride_order_reapproval_required',
  'ride_psp_review',
  'ride_psp_unknown',
  'previous_leg_open',
  'outside_waiting_area',
  'offer_unavailable',
  'invalid_ride_transition',
  'ride_feature_disabled',
  'ride_external_app_unavailable',
  'ride_financial_state',
  'ride_financial_mismatch',
  'ride_operation_conflict',
  'ride_reconciliation_required',
  'driver_has_active_ride',
  'driver_ineligible',
  'driver_not_found',
  'invalid_vehicle',
  'invalid_validity',
  'missing_driver_evidence',
  'invalid_ride_request',
  'invalid_leg',
  'invalid_itinerary',
  'invalid_continuation',
  'verified_route_required',
  'invalid_online',
  'invalid_schedule',
  'invalid_payer',
  'ride_quote_limit',
  'idempotency_conflict',
  'booking_not_eligible',
  'ride_already_requested',
  'ride_payment_pending',
  'ride_notice_required',
  'no_active_tariff',
  'route_unavailable',
  'dispatch_unavailable',
  'quote_unavailable',
  'requote_required',
  // O17 stage 5: who rides and who pays (invites, family, companies, vouchers, invoices, fleets)
  'ride_invite_unavailable',
  'ride_invite_reprice',
  'ride_limit_exceeded',
  'ride_mandate_revoked',
  'ride_account_role_required',
  'ride_voucher_unavailable',
  'ride_approval_required',
  'ride_invoice_closed',
  'ride_invoice_contract_required',
  'ride_invoice_contract_frozen',
  'ride_invoice_program_frozen',
  'ride_invoice_credit_limit',
  'ride_invoice_period_order',
  'ride_invoice_no_payment',
  'ride_minor_unavailable',
  'ride_fleet_review_required',
  'ride_fleet_receiving_required',
  // O17 follow-up (DD118): account ownership transfer
  'ride_account_owner_required',
  'ride_transfer_target_invalid',
  'ride_transfer_dependents_open',
  // O17 stage 6: modalities (market catalog, assistance, reserve, shuttle seats, hourly blocks, intercity)
  'ride_modality_unavailable',
  'ride_assistance_unavailable',
  'ride_reserve_window',
  'ride_terminal_unavailable',
  'ride_seat_unavailable',
  'ride_block_unavailable',
  'ride_extension_unavailable',
  'ride_corridor_unavailable',
  'ride_class_required',
  'ride_capacity_changed',
  'route_measurement_locked',
  'ride_mode_frozen',
  'ride_seat_frozen',
  'ride_rebook_limit',
  'driver_unavailable',
  'ride_voucher_pending',
  'ride_dependent_in_trip',
  // O17 voucher release hold (DD124)
  'ride_voucher_on_hold',
  'ride_voucher_returned',
  // O17 operations registry (DD125)
  'ride_registry_evidence_required',
  'ride_registry_frozen',
  'ride_registry_duplicate',
  'ride_transit_connection_in_use',
  'ride_departure_not_ready',
  // O17 stage 6 rehearsal flows (PAR-603, 605, 607, 608, 609)
  'ride_taxi_fare_unavailable',
  'ride_taxi_permit_required',
  'ride_taxi_permit_expired',
  'ride_moto_clearance_missing',
  'ride_moto_clearance_expired',
  'ride_moto_vehicle_irregular',
  'ride_moto_helmet_missing',
  'ride_moto_area_not_permitted',
  'ride_moto_road_not_permitted',
  'ride_moto_roads_required',
  'ride_pool_unavailable',
  'ride_pool_price_above_cap',
  'ride_pool_walk_above_limit',
  'ride_pool_seats_full',
  'ride_pool_closed',
  'ride_pool_frozen',
  'ride_transit_unit_unavailable',
  'ride_transit_request_open',
  'ride_transit_request_closed',
  'ride_transit_request_expired',
  'ride_rental_requirement_unmet',
  'ride_rental_state_invalid',
  'ride_rental_deposit_invalid',
  'ride_rental_outside_pickup_window',
  'ride_av_outside_zone',
  'ride_av_outside_hours',
  'ride_av_conditions_unmet',
  'ride_av_confirmation_required',
  'ride_av_state_invalid',
  // O17 scoreboard (DD126)
  'o17_criteria_frozen',
  'o17_criterion_not_frozen',
  'o17_criterion_excluded',
  'o17_criterion_duplicate',
  'o17_pilot_draft_conflict',
  'o17_exclusion_reason_required',
  'o17_live_proof_required',
  'o17_live_reference_required',
  'o17_record_immutable',
  'o17_proof_before_freeze',
  'o17_live_deployment_required',
  // Release console of the live shift (20261128100701)
  'ride_activation_domain_unknown',
  'ride_activation_evidence_required',
  'ride_activation_switch_order',
  'ride_activation_needs_area',
  'ride_activation_needs_modality',
  'ride_activation_needs_finance',
  'ride_activation_not_operational',
  'ride_activation_not_found',
  'ride_activation_no_change',
  'ride_activation_pending_exists',
  'ride_activation_not_pending',
  'ride_activation_expired',
  'ride_activation_own_proposal',
  'ride_activation_stale',
  'ride_tariff_too_soon',
  'ride_tariff_date_taken',
  'ride_tariff_started',
  'ride_no_show_unavailable',
  'ride_no_show_too_soon',
  'ride_no_show_far',
  'ride_activation_proposer_inactive',
  'ride_activation_needs_safety',
  // Safety, staffing, PSP and methods domains (20261128100702, 20261128100703)
  'ride_activation_overlap',
  'ride_activation_staff_invalid',
  'ride_activation_needs_pilot',
  'ride_activation_method_unsupported',
  'ride_activation_needs_corridor',
  'ride_activation_wallet_conflict',
] as const;

export type DatabaseErrorCode = (typeof DATABASE_ERROR_CODES)[number];

/** Codes produced by the app itself, by Supabase Auth, PostgREST, Edge Functions or the network. */
const CLIENT_ERROR_CODES = [
  'backend_disabled',
  'not_authenticated',
  'session_expired',
  'permission_denied',
  'not_found',
  'duplicate',
  'invalid_reference',
  'invalid_input',
  'otp_invalid',
  'otp_disabled',
  'invalid_email',
  'invalid_phone',
  'sms_unavailable',
  'email_unavailable',
  'signup_disabled',
  'user_banned',
  'captcha_failed',
  'rate_limited',
  'active_bookings',
  'function_unavailable',
  'provider_unavailable',
  'provider_rate_limited',
  'provider_timeout',
  'not_configured',
  'pro_required',
  'profile_incomplete',
  'cpf_cnpj_required',
  'customer_document_missing',
  // Edge Functions (conflicts of payments, charges, subscriptions and onboarding)
  'already_paid',
  'booking_not_canceled',
  'booking_not_chargeable',
  'booking_not_payable',
  'quote_not_accepted',
  'platform_booking',
  'own_booking',
  'price_missing',
  'payment_in_progress',
  'provider_payment_account_missing',
  'payment_key_missing',
  'already_onboarded',
  'onboarding_in_progress',
  'payout_key_missing',
  'payout_key_wait',
  'payout_nothing',
  'already_subscribed',
  'no_subscription',
  'provider_not_approved',
  'onboarding_ambiguous',
  'payment_replace_failed',
  'auth_delete_failed',
  'timeout',
  'offline',
  'network',
  'server_error',
  'unknown',
] as const;

export type ClientErrorCode = (typeof CLIENT_ERROR_CODES)[number];

export type ErrorCode = DatabaseErrorCode | ClientErrorCode;



export { ERROR_MESSAGES } from '../copy/comum/erros';
import { ERROR_MESSAGES } from '../copy/comum/erros';
import type { PersonErrorCode } from '../copy/comum/erros';

/**
 * The sentence for a refused acceptance (a proposal, a shift offer), whatever the rule behind the refusal. It does not
 * say which rule it was or what was compared, so no contact or record of the other side is revealed.
 */
export const ACCEPT_REFUSED_MESSAGE = 'Não é possível aceitar este pedido agora. Fale com a equipe do WorkEasy.';

const KNOWN_CODES = new Set<string>(Object.keys(ERROR_MESSAGES));

export const isErrorCode = (value: unknown): value is ErrorCode =>
  typeof value === 'string' && KNOWN_CODES.has(value);

export class AppError extends Error {
  readonly code: ErrorCode;
  /** Original error text, for logs only; never shown to the user. */
  readonly detail?: string;

  constructor(code: ErrorCode, options: { cause?: unknown; detail?: string; message?: string } = {}) {
    super(options.message ?? ERROR_MESSAGES[code], { cause: options.cause });
    this.name = 'AppError';
    this.code = code;
    this.detail = options.detail;
  }
}

// Postgres SQLSTATE and PostgREST codes
const SQLSTATE_CODES: Record<string, ErrorCode> = {
  '23505': 'duplicate',
  '23503': 'invalid_reference',
  '23514': 'invalid_input',
  '23502': 'invalid_input',
  '22P02': 'invalid_input',
  '22001': 'invalid_input',
  '22007': 'invalid_input',
  '22008': 'invalid_input',
  '23P01': 'slot_unavailable', // exclusion constraint: overlapping booking or shift
  '42501': 'permission_denied', // also raised by RLS on insert/update
  '57014': 'timeout',
  PGRST116: 'not_found', // .single() returned no row
  PGRST301: 'session_expired',
  PGRST303: 'session_expired',
};

// Supabase Auth error codes (auth-js ErrorCode)
const AUTH_CODES: Record<string, ErrorCode> = {
  otp_expired: 'otp_invalid',
  otp_disabled: 'otp_disabled',
  invalid_credentials: 'otp_invalid',
  email_address_invalid: 'invalid_email',
  email_address_not_authorized: 'invalid_email',
  validation_failed: 'invalid_input',
  phone_provider_disabled: 'sms_unavailable',
  sms_send_failed: 'sms_unavailable',
  email_provider_disabled: 'email_unavailable',
  signup_disabled: 'signup_disabled',
  user_banned: 'user_banned',
  captcha_failed: 'captcha_failed',
  over_request_rate_limit: 'rate_limited',
  over_email_send_rate_limit: 'rate_limited',
  over_sms_send_rate_limit: 'rate_limited',
  session_expired: 'session_expired',
  session_not_found: 'session_expired',
  refresh_token_not_found: 'session_expired',
  refresh_token_already_used: 'session_expired',
  bad_jwt: 'session_expired',
  no_authorization: 'not_authenticated',
  user_not_found: 'not_found',
  request_timeout: 'timeout',
  hook_timeout: 'timeout',
  hook_timeout_after_retry: 'timeout',
};

// Codes our Edge Functions send in { ok: false, error: { code, message } }
// (supabase/functions/_shared/http.ts) that are not codes of this file.
const FUNCTION_CODES: Record<string, ErrorCode> = {
  unauthorized: 'not_authenticated',
  invalid_token: 'not_authenticated',
  confirmation_required: 'invalid_input',
  invalid_json: 'invalid_input',
  feature_disabled: 'backend_disabled',
  assist_declined: 'invalid_input',
  upstream_error: 'function_unavailable',
  assist_unavailable: 'function_unavailable',
  assist_sources_changed: 'function_unavailable',
  assist_busy: 'function_unavailable',
  upstream_timeout: 'timeout',
  assist_timeout: 'timeout',
  internal: 'server_error',
  invalid_response: 'server_error',
  method_not_allowed: 'server_error',
  assist_rate_limited: 'rate_limited',
  assist_consent_required: 'not_allowed',
  payload_too_large: 'invalid_input',
  active_bookings: 'active_bookings',
};

/** A code sent by an Edge Function → ours, or undefined when unknown (the HTTP status decides then). */
const functionCode = (code: string): ErrorCode | undefined => {
  if (isErrorCode(code)) return code;
  if (FUNCTION_CODES[code]) return FUNCTION_CODES[code];
  if (code.endsWith('_not_configured')) return 'not_configured';
  return databaseCode(code);
};

const statusCode = (status: number): ErrorCode => {
  if (status === 401) return 'not_authenticated';
  if (status === 403) return 'permission_denied';
  if (status === 404) return 'not_found';
  if (status === 408 || status === 504) return 'timeout';
  if (status === 409) return 'duplicate';
  if (status === 422 || status === 400) return 'invalid_input';
  if (status === 429) return 'rate_limited';
  if (status === 503) return 'function_unavailable';
  if (status >= 500) return 'server_error';
  return 'unknown';
};

/**
 * Database rules raise their code as the message ("labor_lock"), sometimes
 * followed by detail ("labor_lock: 3 days"). Match only at the start, as a whole word.
 */
const databaseCode = (message: unknown): DatabaseErrorCode | undefined => {
  if (typeof message !== 'string') return undefined;
  const head = message.trim().match(/^[a-z0-9_]+/)?.[0];
  // Every known code that is not of the client: DATABASE_ERROR_CODES itself stays out of the first load
  return isErrorCode(head) && !(CLIENT_ERROR_CODES as readonly string[]).includes(head) ? (head as DatabaseErrorCode) : undefined;
};

/**
 * Generic refusals that functions of the database raise with exactly the meaning the client code
 * already has ("confira os dados", "aguarde", "não encontrado"). Only for P0001 and only when the
 * whole message is the code, so a sentence that merely starts with one of these words is not read as it.
 */
const GENERIC_DATABASE_CODES = ['invalid_input', 'rate_limited', 'not_found'] as const;

const NETWORK_MESSAGE = /failed to fetch|networkerror|network request failed|load failed|fetch failed|err_network|err_internet_disconnected/i;

const isOffline = (): boolean => typeof navigator !== 'undefined' && navigator.onLine === false;

const detailOf = (err: unknown): string | undefined => {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object' && 'message' in err) return String((err as { message: unknown }).message);
  return typeof err === 'string' ? err : undefined;
};

const codeOf = (err: unknown): ErrorCode => {
  if (typeof err === 'string') return databaseCode(err) ?? (isErrorCode(err) ? err : 'unknown');
  if (!err || typeof err !== 'object') return 'unknown';

  const e = err as { name?: unknown; code?: unknown; message?: unknown; status?: unknown; error?: unknown };
  const name = typeof e.name === 'string' ? e.name : '';

  // Our own Edge Functions answer { ok: false, error: { code, message, details? } }
  if (e.error && typeof e.error === 'object') {
    const bodyCode = (e.error as { code?: unknown }).code;
    const fromBody = typeof bodyCode === 'string' ? functionCode(bodyCode) : undefined;
    if (fromBody) return fromBody;
  }

  // Rules raised by the database: errcode P0001 (raise exception) with the code as message
  const rule = databaseCode(e.message);
  if (rule) return rule;
  // The database also raises a few generic codes that the app already has a sentence for
  if (e.code === 'P0001' && typeof e.message === 'string') {
    const head = e.message.trim().match(/^[a-z_]+$/)?.[0];
    if (head && (GENERIC_DATABASE_CODES as readonly string[]).includes(head)) return head as ErrorCode;
  }

  if (typeof e.code === 'string') {
    if (SQLSTATE_CODES[e.code]) return SQLSTATE_CODES[e.code];
    if (AUTH_CODES[e.code]) return AUTH_CODES[e.code];
    if (isErrorCode(e.code)) return e.code;
  }

  // The sign-in service answered, and the answer is a failure of ours: not the internet of the person
  if (name === 'AuthRetryableFetchError' && typeof e.status === 'number' && e.status >= 500) return statusCode(e.status);
  // It puts its own name on a request cut short too, and only the text says so ("signal is aborted…", lib/supabase.ts)
  if (name === 'AuthRetryableFetchError' && /\babort/i.test(String(e.message ?? ''))) return 'timeout';
  if (name === 'FunctionsFetchError' || name === 'AuthRetryableFetchError') return isOffline() ? 'offline' : 'network';
  if (name === 'FunctionsRelayError') return 'function_unavailable';
  // supabase-js hands over a request that was cut short as text ("AbortError: signal is aborted…")
  if (/^(AbortError|TimeoutError)\b/.test(name || String(e.message ?? ''))) return 'timeout';
  if (typeof e.message === 'string' && NETWORK_MESSAGE.test(e.message)) return isOffline() ? 'offline' : 'network';
  if (name === 'AuthSessionMissingError') return 'not_authenticated';

  if (typeof e.status === 'number' && e.status >= 400) return statusCode(e.status);
  return 'unknown';
};

/** Converts anything thrown or returned as `error` by Supabase into an AppError. */
export const toAppError = (err: unknown): AppError => {
  if (err instanceof AppError) return err;
  return new AppError(codeOf(err), { cause: err, detail: detailOf(err) });
};

/**
 * Edge Function failures carry the HTTP response in `context`; its JSON body
 * ({ ok: false, error }) holds our code. Reading it is async, so services call this.
 */
export const toAppErrorAsync = async (err: unknown): Promise<AppError> => {
  if (err instanceof AppError) {
    // Converted before its HTTP response was read (code unknown): look at what caused it
    if (err.code !== 'unknown' || !err.cause) return err;
    const inner = await toAppErrorAsync(err.cause);
    return inner.code === 'unknown' ? err : inner;
  }
  const context = (err as { context?: unknown } | null)?.context;
  // A timeout in FunctionsClient arrives as an AbortError wrapped by FunctionsFetchError.
  if ((err as { name?: unknown } | null)?.name === 'FunctionsFetchError' &&
      context && typeof context === 'object' && 'name' in context &&
      (context.name === 'AbortError' || context.name === 'TimeoutError'))
    return new AppError('timeout', { cause: err });
  if (context && typeof (context as Response).json === 'function') {
    const response = context as Response;
    try {
      const body: unknown = await response.clone().json();
      const code = codeOf(body);
      if (code !== 'unknown') return new AppError(code, { cause: err, detail: detailOf(err) });
    } catch {
      // Body is not JSON: fall back to the HTTP status
    }
    if (typeof response.status === 'number') return new AppError(statusCode(response.status), { cause: err, detail: detailOf(err) });
  }
  return toAppError(err);
};

/** The sentence to show for any error. */
export const errorMessage = (err: unknown): string => toAppError(err).message;

/**
 * The one next step each error offers (plan FD-04): try again, sign in, go back, wait, or talk to a person.
 * Typed over every code a person can meet, so a new code without an action does not compile. Codes only an operator
 * or a hidden product sees are exempt (copy/comum/erros.ts).
 */
export type ErrorAction = 'retry' | 'signin' | 'back' | 'wait' | 'human';

export const ERROR_ACTIONS: Record<PersonErrorCode, ErrorAction> = {
  report_limit: 'human',
  block_limit: 'wait',
  waitlist_limit: 'wait',
  labor_lock: 'back',
  proposal_limit: 'wait',
  request_not_open: 'back',
  ride_scope_expired: 'human',
  ride_service_changed: 'back',
  ride_driver_expired: 'human',
  ride_feature_disabled: 'back',
  ride_external_app_unavailable: 'retry',
  driver_has_active_ride: 'back',
  driver_ineligible: 'back',
  invalid_ride_request: 'back',
  invalid_leg: 'back',
  invalid_continuation: 'back',
  invalid_itinerary: 'back',
  invalid_online: 'back',
  invalid_schedule: 'back',
  invalid_payer: 'back',
  ride_quote_limit: 'wait',
  booking_not_eligible: 'human',
  ride_already_requested: 'back',
  ride_payment_pending: 'back',
  ride_notice_required: 'retry',
  route_unavailable: 'back',
  dispatch_unavailable: 'back',
  quote_unavailable: 'retry',
  requote_required: 'back',
  ride_class_required: 'back',
  ride_capacity_changed: 'retry',
  route_measurement_locked: 'wait',
  ride_mode_frozen: 'back',
  driver_unavailable: 'retry',
  invalid_ride_transition: 'retry',
  ride_no_show_unavailable: 'human',
  ride_no_show_too_soon: 'wait',
  ride_no_show_far: 'retry',
  outside_waiting_area: 'back',
  offer_unavailable: 'retry',
  previous_leg_open: 'back',
  ride_pin_required: 'back',
  ride_pin_unavailable: 'back',
  ride_pin_wait: 'wait',
  ride_identity_verification_required: 'human',
  ride_recording_notice_required: 'back',
  ride_media_disabled: 'back',
  ride_already_rated: 'back',
  ride_support_closed: 'retry',
  ride_support_off_duty: 'human',
  ride_support_unstaffed: 'human',
  share_code_unavailable: 'back',
  not_allowed: 'back',
  invalid_transition: 'retry',
  slot_unavailable: 'back',
  price_changed: 'back',
  booking_period_changed: 'retry',
  booking_reschedule_busy: 'wait',
  booking_reschedule_linked: 'human',
  registry_required: 'back',
  service_retired: 'back',
  too_many_services: 'back',
  documents_missing: 'back',
  terms_required: 'back',
  review_not_allowed: 'back',
  quote_expired: 'back',
  quote_total_changed: 'retry',
  unit_not_allowed: 'back',
  quote_items_invalid: 'back',
  slug_taken: 'back',
  checkin_window: 'back',
  booking_limit: 'wait',
  request_limit: 'wait',
  availability_limit: 'wait',
  availability_overlap: 'back',
  offer_limit: 'wait',
  shift_too_long: 'back',
  offer_declined: 'back',
  household_has_shifts: 'back',
  client_has_history: 'back',
  cpf_cnpj_invalid: 'back',
  quote_daily_limit: 'wait',
  data_request_limit: 'wait',
  request_daily_limit: 'wait',
  consent_daily_limit: 'wait',
  storage_not_empty: 'human',
  free_proposal_limit: 'retry',
  backend_disabled: 'back',
  not_authenticated: 'signin',
  session_expired: 'signin',
  permission_denied: 'back',
  not_found: 'back',
  duplicate: 'back',
  invalid_reference: 'retry',
  invalid_input: 'retry',
  otp_invalid: 'retry',
  otp_disabled: 'human',
  invalid_email: 'back',
  invalid_phone: 'back',
  sms_unavailable: 'retry',
  email_unavailable: 'retry',
  signup_disabled: 'back',
  user_banned: 'human',
  captcha_failed: 'retry',
  rate_limited: 'wait',
  active_bookings: 'human',
  function_unavailable: 'retry',
  provider_unavailable: 'retry',
  provider_rate_limited: 'wait',
  provider_timeout: 'retry',
  not_configured: 'human',
  pro_required: 'retry',
  profile_incomplete: 'back',
  cpf_cnpj_required: 'back',
  customer_document_missing: 'back',
  already_paid: 'back',
  booking_not_canceled: 'back',
  booking_not_chargeable: 'back',
  booking_not_payable: 'back',
  quote_not_accepted: 'back',
  platform_booking: 'back',
  own_booking: 'back',
  price_missing: 'back',
  payment_in_progress: 'wait',
  provider_payment_account_missing: 'back',
  payment_key_missing: 'human',
  already_onboarded: 'back',
  onboarding_in_progress: 'wait',
  payout_key_missing: 'back',
  payout_key_wait: 'wait',
  payout_nothing: 'wait',
  already_subscribed: 'back',
  no_subscription: 'back',
  provider_not_approved: 'wait',
  onboarding_ambiguous: 'human',
  payment_replace_failed: 'retry',
  auth_delete_failed: 'human',
  timeout: 'retry',
  offline: 'retry',
  network: 'retry',
  server_error: 'retry',
  unknown: 'retry',
};

/**
 * The next action for an error. An exempt code is one without an entry above (the type and a test hold it), so the
 * lists of exempt codes stay out of the first load; it only offers a person to talk to.
 */
export const errorAction = (err: unknown): ErrorAction => {
  const { code } = toAppError(err);
  return (ERROR_ACTIONS as Partial<Record<ErrorCode, ErrorAction>>)[code] ?? 'human';
};
