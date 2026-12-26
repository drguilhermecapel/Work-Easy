// Contract of a payment provider (plan FD-13, docs/ARQUITETURA.md, "Contrato de provedor de pagamento").
// Server only. The ledger of this app (public.payments, the booking states) stays the source of truth:
// a provider moves money and answers what it knows, it never decides the state of a booking.
//
// Every answer says what is known. "unknown" is a real outcome (a timeout after the request left, a 5xx,
// an answer that cannot be read): the operation may have happened, and it is never read as a refusal.
// Amounts are always whole cents of the market's currency. No card number passes through here.
import type { PaymentMethod } from '../types.ts';

/** What the account of this provider was granted; an operation outside it answers `unsupported`, without a call. */
export interface PaymentCapabilities {
  pix: boolean;
  card: boolean;
  boleto: boolean;
  /** Part of a charge goes straight to the recipient. */
  split: boolean;
  /** The provider holds the amount until it is told to release it. */
  custody: boolean;
  /** Recipients are created through this contract. */
  recipients: boolean;
  /** Money leaves the platform's balance to a recipient's key. */
  payouts: boolean;
  /**
   * Whether the provider itself refuses a second operation under the same key. When it does not, the
   * caller protects itself (one attempt at a time and one open charge per booking, in the database) and
   * looks for what is already there before it repeats.
   */
  nativeIdempotency: boolean;
}

/**
 * `state`: what was asked does not fit what the charge is now (already paid, already removed), so read it.
 * `credentials`: the key of the server was refused. `destination`: the Pix key the money would go to was refused. `request`: anything else in what was sent.
 */
export type RefusalReason = 'state' | 'not_found' | 'credentials' | 'request' | 'unsupported' | 'destination';

/** `error` is what the app may see; `cause` is the original, for the log. */
export type Failure =
  | { status: 'refused'; reason: RefusalReason; error: unknown; cause: unknown }
  | { status: 'unknown'; error: unknown; cause: unknown };

/** This app's key for one intention: the same key never means two operations. Required wherever something is created or moved. */
export interface Keyed {
  idempotencyKey: string;
}

export interface PayerInput extends Keyed {
  name: string;
  document: string;
  email?: string;
  phone?: string;
  /** This app's reference of the person. */
  reference: string;
}
export type PayerOutcome = { status: 'created'; ref: string } | Failure;

export interface ChargeShare {
  recipientRef: string;
  amountCents: number;
  /** `fixed`: exactly this amount. `proportional`: the same part of what is left after the provider's fee. */
  basis: 'fixed' | 'proportional';
}
export interface ChargeInput extends Keyed {
  payerRef: string;
  method: PaymentMethod;
  amountCents: number;
  /** Calendar day in the market, YYYY-MM-DD. */
  dueDate: string;
  description: string;
  reference: string;
  share?: ChargeShare;
}
export interface CreatedCharge {
  ref: string;
  /** What the provider registered; null when it did not say or did not say it in whole cents. */
  grossCents: number | null;
  /** What is left after the provider's fee, when it says. */
  netCents: number | null;
  invoiceUrl: string | null;
  /** The provider's answer, already without card data, to be kept with the payment. */
  raw: unknown;
}
export type ChargeOutcome = { status: 'created'; charge: CreatedCharge } | Failure;

/** `gone`: removed, or not known in this account. `other`: a state this app does not act on by itself. */
export type ChargeState = 'pending' | 'paid' | 'refunded' | 'gone' | 'other';
/**
 * What the bank says of a charge right now. `received`: the money is available in the account, and neither a refund nor a
 * dispute is running. `refundedCents`: what already went back, or is going.
 */
export type SettledChargeOutcome =
  | { status: 'known'; received: boolean; grossCents: number | null; netCents: number | null; refundedCents: number | null }
  | Failure;
export type ChargeStateOutcome = { status: 'known'; state: ChargeState } | Failure;

/** Every charge this account holds under a reference, whoever recorded it. */
export type FindChargesOutcome = { status: 'found'; charges: Array<{ ref: string; state: ChargeState }> } | Failure;

export type NetOutcome = { status: 'estimated'; grossCents: number | null; netCents: number | null } | Failure;
export type PixCodeOutcome = { status: 'ready'; payload: string; imageBase64: string } | Failure;
export type CancelChargeOutcome = { status: 'canceled' } | Failure;
/** `in_progress`: accepted, and the money has not gone back yet. */
export type RefundOutcome = { status: 'refunded' | 'in_progress' } | Failure;

export interface RecipientInput extends Keyed {
  name: string;
  document: string;
  email: string;
  phone: string;
  reference: string;
}
export type RecipientOutcome = { status: 'created'; ref: string } | Failure;

export interface PayoutInput extends Keyed {
  recipientRef: string;
  amountCents: number;
  reference: string;
}
export type PayoutOutcome = { status: 'paid' | 'in_progress'; ref: string } | Failure;

export interface PaymentProvider {
  /** Stored in payments.provider. */
  readonly code: string;
  readonly capabilities: PaymentCapabilities;
  createPayer(input: PayerInput): Promise<PayerOutcome>;
  /** What would be left of a charge after the fee. Creates nothing and sends no personal data. */
  estimateNet(input: { amountCents: number; method: Exclude<PaymentMethod, 'undefined'> }): Promise<NetOutcome>;
  createCharge(input: ChargeInput): Promise<ChargeOutcome>;
  chargeState(ref: string): Promise<ChargeStateOutcome>;
  settledCharge(ref: string): Promise<SettledChargeOutcome>;
  /** The charges created with this reference: what tells whether an unanswered creation happened. */
  findCharges(reference: string): Promise<FindChargesOutcome>;
  pixCode(ref: string): Promise<PixCodeOutcome>;
  /** Removes a charge nobody paid. */
  cancelCharge(ref: string): Promise<CancelChargeOutcome>;
  /** Gives the whole amount back to the payer. */
  refundCharge(ref: string, input: Keyed & { description?: string }): Promise<RefundOutcome>;
  createRecipient(input: RecipientInput): Promise<RecipientOutcome>;
  payout(input: PayoutInput): Promise<PayoutOutcome>;
}

export type PixKeyType = 'cpf' | 'cnpj' | 'email' | 'phone' | 'random';

/** `in_progress` is not a confirmation: ask `transferState` until it is `paid` or `failed`. */
export interface TransferView {
  status: 'paid' | 'in_progress' | 'failed';
  ref: string;
  amountCents: number | null;
  feeCents: number | null;
}
/** `missing`: every transfer of the account was read, and none has this reference. */
export type FindTransferOutcome = TransferView | { status: 'missing' } | Failure;

/**
 * An account that sends money to a Pix key: the one of a recipient, with the recipient's own key (plan QT-12), or the
 * platform's, for the payments kept there until the client confirms the job (DD240).
 */
export interface RecipientWallet {
  balance(): Promise<{ status: 'known'; cents: number } | Failure>;
  /** Sends the money to a Pix key. An unknown outcome is looked up with `findTransfer`, never repeated. */
  transfer(input: { amountCents: number; keyType: PixKeyType; key: string; reference: string }): Promise<TransferView | Failure>;
  transferState(ref: string, reference: string): Promise<TransferView | Failure>;
  /** `since`: the transfer cannot be older than this, so older ones need not be read. */
  findTransfer(reference: string, since?: Date): Promise<FindTransferOutcome>;
}

/**
 * What a webhook becomes before this app acts on it. Defined here and not in use yet: asaas-webhook keeps
 * its own path until it is touched. The rules of whoever uses it: check the sender before reading the body;
 * keep `eventId` unique per provider; treat the event as a hint and read `chargeState` before granting money.
 */
export interface PaymentProviderEvent {
  provider: string;
  eventId: string;
  chargeRef: string;
  state: ChargeState;
  /** ISO instant the provider gave, or null when it gave none. */
  occurredAt: string | null;
}

/** An operation outside the capabilities: refused here, and nothing leaves the server. */
export function unsupported(code: string, operation: string): Failure {
  const error = new Error(`payment provider ${code} does not offer ${operation}`);
  return { status: 'refused', reason: 'unsupported', error, cause: error };
}

export const isFailure = (outcome: { status: string }): outcome is Failure => outcome.status === 'refused' || outcome.status === 'unknown';

/** The value of an answer that worked, or the error the app may see. */
export function orThrow<T extends { status: string }>(outcome: T | Failure): Exclude<T, Failure> {
  if (outcome.status === 'refused' || outcome.status === 'unknown') throw (outcome as Failure).error;
  return outcome as Exclude<T, Failure>;
}
