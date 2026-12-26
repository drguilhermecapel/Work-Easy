// payments-create (cliente): charges an `accepted` platform booking through the
// platform's account at the payment provider of the market (today Asaas), with a split to the provider's wallet
// (amount − platform fee). Pix returns the QR code; card and boleto use the
// provider's invoice page (`invoice_url`), so the app never handles card numbers.

import { addDays, saoPauloDate } from '../_shared/dates.ts';
import {
  type AuditEntry, type AuthUser, type BaseDeps, auditSafely, corsOf, isUniqueViolation, validated,
} from '../_shared/handler-kit.ts';
import { errors, HttpError, readJson, route } from '../_shared/http.ts';
import { type ChargeInput, type CreatedCharge, orThrow, type PaymentProvider } from '../_shared/payment-provider/contract.ts';
import { providerShareCents } from '../_shared/split.ts';
import { PAYMENT_METHODS, type PaymentMethod, type PaymentStatus } from '../_shared/types.ts';
import { cpfCnpj, object, oneOf, optional, uuid } from '../_shared/validate.ts';

export interface BookingForPayment {
  id: string;
  client_id: string | null;
  provider_id: string;
  occupation_slug: string;
  service_fee_policy_version?: string | null;
  service_fee_covered_by_pro?: boolean;
  service_fee_offered?: boolean;
  status: string;
  origin: string;
  price_cents: number | null;
  platform_fee_cents: number | null;
}

export interface PaymentRecord {
  id: string;
  asaas_payment_id: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount_cents: number;
  invoice_url: string | null;
  service_split_review_required?: boolean;
  pix_qr_code: string | null;
  pix_payload: string | null;
  due_date: string | null;
}

export interface NewPayment {
  booking_id: string | null;
  quote_id: string | null;
  provider_id: string;
  payer_id: string | null;
  asaas_payment_id: string;
  method: PaymentMethod;
  amount_cents: number;
  platform_fee_cents: number;
  status: PaymentStatus;
  escrow: boolean;
  invoice_url: string | null;
  service_split_review_required?: boolean;
  pix_qr_code: string | null;
  pix_payload: string | null;
  due_date: string;
  raw: unknown;
}

/** One attempt at a time to create the charge of a reference, held by the database. */
export interface ChargeClaims {
  /** The token of this attempt, or null while another one holds the reference. */
  claim(reference: string): Promise<string | null>;
  release(reference: string, token: string): Promise<void>;
}

export interface PaymentsCreateDeps extends BaseDeps {
  /** The provider of the market with the platform's account, or null when it is not configured. */
  payments: PaymentProvider | null;
  claims: ChargeClaims;
  session(req: Request): Promise<{ user: AuthUser; getBooking(id: string): Promise<BookingForPayment | null> } | null>;
  admin: {
    /** True when the booking already has a payment received/confirmed/held/released. */
    hasPaidPayment(bookingId: string): Promise<boolean>;
    findOpenPayment(bookingId: string): Promise<PaymentRecord | null>;
    getProviderWallet(providerId: string): Promise<string | null>;
    /**
     * platform_settings.escrow_enabled (DD240). `hold`: the whole payment stays in the platform's account until the client
     * confirms the job. `key`: who works already said the Pix key it goes to.
     */
    chargeTerms(providerId: string): Promise<{ hold: boolean; key: boolean }>;
    getCustomerId(userId: string): Promise<string | null>;
    saveCustomerId(userId: string, asaasCustomerId: string): Promise<void>;
    getProfile(userId: string): Promise<{ full_name: string | null; phone: string | null } | null>;
    /** Rejects with a unique violation (23505) when the database already has a pending charge for the booking. */
    insertPayment(row: NewPayment): Promise<{ id: string }>;
    markPaymentCanceled(id: string): Promise<void>;
    audit(entry: AuditEntry): Promise<void>;
  };
}

export const ALREADY_PAID = 'already_paid';
export const ALREADY_PAID_MESSAGE = 'Este item já foi pago. Não é possível cobrar de novo.';

const Body = object({
  booking_id: uuid(),
  method: oneOf(PAYMENT_METHODS),
  cpf_cnpj: optional(cpfCnpj()),
});

function splitUnderReview() {
  return errors.conflict('service_split_review', 'Esta cobrança aguarda conferência do repasse. Entre em contato com o suporte.');
}

export function paymentView(p: PaymentRecord, reused: boolean) {
  if (p.service_split_review_required) throw splitUnderReview();
  return {
    payment_id: p.id,
    asaas_payment_id: p.asaas_payment_id,
    method: p.method,
    status: p.status,
    amount_cents: p.amount_cents,
    due_date: p.due_date,
    invoice_url: p.invoice_url,
    pix: p.pix_payload ? { payload: p.pix_payload, qr_code_base64: p.pix_qr_code } : null,
    reused,
  };
}

export interface CustomerStore {
  getCustomerId(userId: string): Promise<string | null>;
  saveCustomerId(userId: string, asaasCustomerId: string): Promise<void>;
  getProfile(userId: string): Promise<{ full_name: string | null; phone: string | null } | null>;
}

/** Ensures a payer for a WorkEasy user in the platform account of the provider. */
export async function ensurePlatformCustomer(
  deps: { admin: CustomerStore; payments: PaymentProvider },
  user: AuthUser,
  document: string | undefined,
): Promise<string> {
  const existing = await deps.admin.getCustomerId(user.id);
  if (existing) return existing;
  if (!document) {
    throw new HttpError(400, 'cpf_cnpj_required', 'Informe o CPF ou CNPJ para o primeiro pagamento.');
  }
  const profile = await deps.admin.getProfile(user.id);
  const name = profile?.full_name?.trim();
  if (!name) throw new HttpError(400, 'profile_incomplete', 'Complete seu nome no perfil antes de pagar.');
  const reference = `user:${user.id}`;
  const payer = orThrow(await deps.payments.createPayer({
    name,
    document,
    email: user.email ?? undefined,
    phone: profile?.phone ?? undefined,
    reference,
    idempotencyKey: reference,
  }));
  await deps.admin.saveCustomerId(user.id, payer.ref);
  return payer.ref;
}

/** The open charge stays when it is for the same method and not past its due date (due today is still valid). */
export function canReuseCharge(open: PaymentRecord, wanted: { method: PaymentMethod; today: string }): boolean {
  const stillValid = open.due_date === null || open.due_date >= wanted.today;
  return open.method === wanted.method && stillValid;
}

export const REPLACE_FAILED_MESSAGE =
  'Não foi possível trocar a forma de pagamento agora. A cobrança anterior continua em aberto; tente de novo.';

/**
 * Refuses a replacement when the provider already shows the open charge as paid. Runs before anything
 * new is created there.
 */
export async function refuseIfSettled(provider: PaymentProvider, open: PaymentRecord): Promise<void> {
  const { state } = orThrow(await provider.chargeState(open.asaas_payment_id));
  if (state === 'paid') throw errors.conflict(ALREADY_PAID, ALREADY_PAID_MESSAGE);
}

/**
 * Removes a charge that WorkEasy will not keep: one created moments ago, which no row points to.
 * A charge the provider no longer has is already gone; any other failure is logged, and the caller
 * keeps its own error.
 */
export async function discardCharge(
  provider: PaymentProvider,
  chargeRef: string,
  logError: (error: unknown) => void,
): Promise<void> {
  const outcome = await provider.cancelCharge(chargeRef);
  if (outcome.status === 'canceled') return;
  if (outcome.status === 'refused' && outcome.reason === 'not_found') return;
  logError(outcome.cause);
  logError(new Error(`charge ${chargeRef} left in ${provider.code} without a payments row`));
}

/**
 * 'canceled': the provider removed the charge, or it is gone there. 'settled': the provider refuses to
 * remove a charge it has settled. Any other refusal, and an unknown outcome, is thrown.
 */
async function cancelAtProvider(provider: PaymentProvider, chargeRef: string): Promise<'canceled' | 'settled'> {
  const outcome = await provider.cancelCharge(chargeRef);
  if (outcome.status === 'canceled') return 'canceled';
  if (outcome.status === 'refused' && outcome.reason === 'not_found') return 'canceled';
  if (outcome.status === 'refused' && outcome.reason === 'state') {
    // Read the charge to tell a paid one from another refusal
    const { state } = orThrow(await provider.chargeState(chargeRef));
    if (state === 'gone') return 'canceled';
    if (state === 'paid') return 'settled';
  }
  throw outcome.cause;
}

/** The provider did not say whether the charge was created. */
class UncertainCharge extends Error {
  constructor(override readonly cause: unknown) {
    super('charge creation without an answer');
  }
}

function chargeInProgress() {
  return errors.conflict('payment_in_progress', 'Esta cobrança está sendo preparada. Espere 3 minutos e tente de novo.');
}

/**
 * Runs `act` as the only attempt to charge this reference. The claim is given back once the outcome is known.
 * When it is not, the claim stays: it expires in 3 minutes, later than any call of this attempt can still be
 * running, and only then does another attempt look for the charge at the provider (clearLeftovers).
 */
export async function withChargeClaim<T>(
  deps: { claims: ChargeClaims; logError(error: unknown): void },
  reference: string,
  act: (attempt: string) => Promise<T>,
): Promise<T> {
  const attempt = await deps.claims.claim(reference);
  if (!attempt) throw chargeInProgress();
  let known = true;
  try {
    return await act(attempt);
  } catch (error) {
    if (!(error instanceof UncertainCharge)) throw error;
    known = false;
    deps.logError(error.cause);
    throw chargeInProgress();
  } finally {
    // A claim that could not be given back expires by itself
    if (known) await deps.claims.release(reference, attempt).catch(deps.logError);
  }
}

/** Creates the charge inside withChargeClaim: an answer that never came keeps the claim. */
export async function createClaimedCharge(provider: PaymentProvider, input: ChargeInput): Promise<CreatedCharge> {
  const outcome = await provider.createCharge(input);
  if (outcome.status === 'unknown') throw new UncertainCharge(outcome.cause);
  return orThrow(outcome).charge;
}

/**
 * Removes the charges of this reference that the provider still holds open and WorkEasy does not count on: an
 * earlier creation whose answer was lost, or one that could not be discarded. Nobody saw their links. When one
 * of them is paid, or cannot be removed, nothing new is created. Runs inside withChargeClaim, so a charge found
 * here is never one that another request has just made.
 */
export async function clearLeftovers(input: {
  provider: PaymentProvider;
  reference: string;
  open: PaymentRecord | null;
  logError(error: unknown): void;
}): Promise<void> {
  const { charges } = orThrow(await input.provider.findCharges(input.reference));
  const others = charges.filter(({ ref }) => ref !== input.open?.asaas_payment_id);
  const refusePaid = (ref: string) => {
    input.logError(new Error(`charge ${ref} is paid in ${input.provider.code} and does not count as paid here`));
    return errors.conflict(ALREADY_PAID, ALREADY_PAID_MESSAGE);
  };
  const paid = others.find(({ state }) => state === 'paid');
  if (paid) throw refusePaid(paid.ref);
  for (const { ref } of others.filter(({ state }) => state === 'pending')) {
    let outcome: 'canceled' | 'settled';
    try {
      outcome = await cancelAtProvider(input.provider, ref);
    } catch (error) {
      input.logError(error);
      throw chargeInProgress();
    }
    if (outcome === 'settled') throw refusePaid(ref);
  }
}

/**
 * Replaces the open charge with the new one, which already exists at the provider. The open charge is
 * canceled there first and then marked canceled in the table: its row is never deleted. When the provider
 * shows it as paid, the new charge is removed and the request is refused (already_paid). When the
 * cancel fails for any other reason, the new charge is removed, the open one stays pending, the
 * failure is logged and the request fails with 502. (Two pending rows for one booking are refused by
 * payments_one_pending_per_booking_uidx, so a new charge cannot be kept next to the open one.)
 */
export async function replaceOpenCharge(input: {
  provider: PaymentProvider;
  open: PaymentRecord;
  replacementRef: string;
  markCanceled(id: string): Promise<void>;
  logError(error: unknown): void;
}): Promise<void> {
  let outcome: 'canceled' | 'settled';
  try {
    outcome = await cancelAtProvider(input.provider, input.open.asaas_payment_id);
  } catch (error) {
    input.logError(error);
    await discardCharge(input.provider, input.replacementRef, input.logError);
    throw new HttpError(502, 'payment_replace_failed', REPLACE_FAILED_MESSAGE);
  }
  if (outcome === 'settled') {
    await discardCharge(input.provider, input.replacementRef, input.logError);
    throw errors.conflict(ALREADY_PAID, ALREADY_PAID_MESSAGE);
  }
  try {
    await input.markCanceled(input.open.id);
  } catch (error) {
    // The open charge is already canceled at the provider: the replacement must not stay without a row
    await discardCharge(input.provider, input.replacementRef, input.logError);
    throw error;
  }
}

/**
 * Stores a charge already created at the provider. If the database refuses it (a
 * concurrent request got there first, or any failure) that charge is
 * removed so the payer cannot pay a charge WorkEasy has no record of; on a
 * duplicate the winner's charge is returned.
 */
export async function saveCharge(input: {
  provider: PaymentProvider;
  row: NewPayment;
  insert(row: NewPayment): Promise<{ id: string }>;
  findOpen(): Promise<PaymentRecord | null>;
  logError(error: unknown): void;
}): Promise<{ saved: { id: string } } | { existing: PaymentRecord }> {
  try {
    return { saved: await input.insert(input.row) };
  } catch (error) {
    await discardCharge(input.provider, input.row.asaas_payment_id, input.logError);
    if (isUniqueViolation(error)) {
      const existing = await input.findOpen();
      if (existing) return { existing };
    }
    throw error;
  }
}

/** Only an amount in whole cents can fund the exact centavo promised in the accepted service. */
function coversFixedPayout(amountCents: number, dueCents: number, grossCents: number | null, netCents: number | null): boolean {
  return grossCents === amountCents && netCents !== null && netCents >= dueCents && netCents <= amountCents;
}

async function confirmAvailableNet(provider: PaymentProvider, amountCents: number, payout: number, method: PaymentMethod) {
  if (method === 'undefined') {
    throw errors.conflict('service_split_method', 'Escolha Pix, boleto ou cartão para calcular o repasse do serviço.');
  }
  const estimate = orThrow(await provider.estimateNet({ amountCents, method }));
  if (!coversFixedPayout(amountCents, payout, estimate.grossCents, estimate.netCents)) {
    throw errors.conflict('service_split_unavailable', 'Esta forma de pagamento não cobre o repasse contratado. Escolha outra ou fale com o suporte.');
  }
}

export function handler(req: Request, deps: PaymentsCreateDeps): Promise<Response> {
  return route(req, { methods: ['POST'], ...corsOf(deps), onError: deps.logError }, async () => {
    const session = await deps.session(req);
    if (!session) throw errors.unauthorized();
    const { payments } = deps;
    if (!payments) throw errors.paymentsNotConfigured();
    const input = validated(Body, await readJson(req));
    const { user } = session;

    const booking = await session.getBooking(input.booking_id);
    if (!booking) throw errors.notFound('Atendimento');
    if (booking.client_id !== user.id) throw errors.notAllowed('Só o cliente do atendimento pode pagar.');
    if (booking.origin !== 'platform') {
      throw errors.conflict('own_booking', 'Atendimentos de clientes próprios são cobrados pelo prestador.');
    }
    if (booking.status !== 'accepted') {
      throw errors.conflict('booking_not_payable', 'Só atendimentos aceitos podem ser pagos.');
    }
    const amount = booking.price_cents ?? 0;
    if (amount <= 0) throw errors.conflict('price_missing', 'O atendimento não tem valor definido.');

    // Paid but the webhook has not moved the booking yet: charging again would make the client pay twice
    if (await deps.admin.hasPaidPayment(booking.id)) throw errors.conflict(ALREADY_PAID, ALREADY_PAID_MESSAGE);

    const today = saoPauloDate(deps.now());
    const reusable = async () => {
      const open = await deps.admin.findOpenPayment(booking.id);
      if (open?.service_split_review_required) throw splitUnderReview();
      return { open, reuse: open !== null && canReuseCharge(open, { method: input.method, today }) };
    };
    const before = await reusable();
    if (before.open && before.reuse) return { data: paymentView(before.open, true) };

    const reference = `booking:${booking.id}`;
    return await withChargeClaim(deps, reference, async attempt => {
      // Read again: another attempt may have finished since
      const { open, reuse } = await reusable();
      if (open && reuse) return { data: paymentView(open, true) };
      if (open) await refuseIfSettled(payments, open);

      const { hold, key } = await deps.admin.chargeTerms(booking.provider_id);
      // Kept payments ask for the key only: without it the money would have nowhere to go after the confirmation
      const wallet = hold ? null : await deps.admin.getProviderWallet(booking.provider_id);
      if (hold ? !key : !wallet) {
        throw errors.conflict('provider_payment_account_missing', 'O prestador ainda não disse onde quer receber.');
      }

      const fee = booking.platform_fee_cents ?? 0;
      const recurringOffer = Boolean(booking.service_fee_policy_version && booking.service_fee_offered && !booking.service_fee_covered_by_pro);
      const contractedFee = Math.floor(amount / 10);
      if (recurringOffer && fee !== 0 && fee !== contractedFee) throw splitUnderReview();
      // A waiver issued while charging was suspended preserves the original no-commission checkout.
      const fixedProviderPayout = recurringOffer && fee === contractedFee;
      const providerCents = providerShareCents({ amountCents: amount, platformFeeCents: fee });

      if (fixedProviderPayout) await confirmAvailableNet(payments, amount, providerCents, input.method);
      const payerRef = await ensurePlatformCustomer({ admin: deps.admin, payments }, user, input.cpf_cnpj);
      const dueDate = addDays(today, 1);
      await clearLeftovers({ provider: payments, reference, open, logError: deps.logError });
      const charge = await createClaimedCharge(payments, {
        payerRef,
        method: input.method,
        amountCents: amount,
        dueDate,
        // Generic on purpose: the processor and the payer's statement see this text, not the service category
        description: 'WorkEasy: atendimento',
        reference,
        share: wallet ? { recipientRef: wallet, amountCents: providerCents, basis: fixedProviderPayout ? 'fixed' : 'proportional' } : undefined,
        // One attempt: what an earlier one left behind was removed just above, so its key must not bring it back
        idempotencyKey: `${reference}:${attempt}`,
      });

      let pix: { payload: string; imageBase64: string } | null = null;
      // A different final tariff (or absent net) goes to reconciliation without a payable link.
      const needsReview = fixedProviderPayout && !coversFixedPayout(amount, providerCents, charge.grossCents, charge.netCents);
      if (!needsReview && input.method === 'pix') {
        const code = await payments.pixCode(charge.ref);
        if (code.status === 'ready') pix = code;
        // The charge exists; the QR code can still be read on the invoice page
        else deps.logError(code.error);
      }

      const row: NewPayment = {
        booking_id: booking.id,
        quote_id: null,
        provider_id: booking.provider_id,
        payer_id: user.id,
        asaas_payment_id: charge.ref,
        method: input.method,
        amount_cents: amount,
        platform_fee_cents: fee,
        status: 'pending',
        escrow: hold,
        invoice_url: needsReview ? null : charge.invoiceUrl,
        service_split_review_required: needsReview,
        pix_qr_code: pix?.imageBase64 ?? null,
        pix_payload: pix?.payload ?? null,
        due_date: dueDate,
        raw: charge.raw,
      };
      // The new charge exists at the provider: the open one is replaced only now, never before
      if (open) {
        await replaceOpenCharge({
          provider: payments,
          open,
          replacementRef: charge.ref,
          markCanceled: deps.admin.markPaymentCanceled,
          logError: deps.logError,
        });
      }
      const outcome = await saveCharge({
        provider: payments,
        row,
        insert: deps.admin.insertPayment,
        findOpen: () => deps.admin.findOpenPayment(booking.id),
        logError: deps.logError,
      });
      if ('existing' in outcome) return { data: paymentView(outcome.existing, true) };
      // Canceled while the provider was answering: the cancellation found no charge to void, so it is voided here
      const current = await session.getBooking(booking.id).catch(error => {
        deps.logError(error);
        return booking;
      });
      if (current?.status !== 'accepted') {
        try {
          if ((await cancelAtProvider(payments, charge.ref)) === 'canceled') await deps.admin.markPaymentCanceled(outcome.saved.id);
        } catch (error) {
          // The row stays pending: the daily reconciliation still sees the charge
          deps.logError(error);
        }
        throw errors.conflict('booking_not_payable', 'Só atendimentos aceitos podem ser pagos.');
      }
      const saved = outcome.saved;
      // The charge exists at the provider: a failed audit is logged, never returned
      await auditSafely(deps, {
        actor_id: user.id,
        action: 'payment.create',
        entity: 'payments',
        entity_id: saved.id,
        data: { booking_id: booking.id, amount_cents: amount, platform_fee_cents: fee, method: input.method, asaas_payment_id: charge.ref },
      });

      return {
        status: 201,
        data: paymentView({ ...row, id: saved.id }, false),
      };
    });
  });
}
