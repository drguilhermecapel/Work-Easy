// Asaas behind the contract of payment providers. It wraps the client without changing any request: same
// paths, same bodies, same order. This is the only new code allowed to import the client directly
// (test/functions/asaas-imports-ratchet.test.ts).
import { type AsaasClient, AsaasError } from '../asaas-client.ts';
import { ASAAS_PAID, ASAAS_UNPAID, redactAsaasPayload } from '../asaas-events.ts';
import { toHttpError } from '../handler-kit.ts';
import { centsToReais } from '../money.ts';
import { buildProviderSplit } from '../split.ts';
import { BILLING_TYPE } from '../types.ts';
import {
  type ChargeState, type Failure, type PaymentCapabilities, type PaymentProvider, type PixKeyType, type RecipientWallet,
  type RefusalReason, type TransferView, unsupported,
} from './contract.ts';

export const ASAAS_CODE = 'asaas';

const CAPABILITIES: PaymentCapabilities = {
  pix: true,
  card: true,
  boleto: true,
  split: true,
  custody: false,
  // Subaccounts are created by asaas-onboard, which also keeps their key; it moves here when it is touched
  recipients: false,
  payouts: false,
  // The client sends no key: the caller claims the reference in the database and looks with findCharges
  nativeIdempotency: false,
};

function refusal(status: number): RefusalReason {
  if (status === 404) return 'not_found';
  if (status === 400 || status === 409) return 'state';
  if (status === 401 || status === 403) return 'credentials';
  return 'request';
}

/** Only a 4xx says that nothing happened. A 5xx, a timeout, a cut connection or an unreadable answer does not. */
function failure(cause: unknown): Failure {
  const error = toHttpError(cause);
  if (cause instanceof AsaasError && cause.status >= 400 && cause.status < 500) {
    return { status: 'refused', reason: refusal(cause.status), error, cause };
  }
  return { status: 'unknown', error, cause };
}

async function answer<T>(call: () => Promise<T>): Promise<T | Failure> {
  try {
    return await call();
  } catch (cause) {
    return failure(cause);
  }
}

/** Reais of an Asaas answer in cents, or null when it is missing or is not a whole number of cents. */
function exactCents(reais: unknown): number | null {
  if (typeof reais !== 'number') return null;
  const cents = Math.round(reais * 100);
  return Number.isSafeInteger(cents) && cents / 100 === reais ? cents : null;
}

function stateOf(remote: { status: string; deleted?: boolean } | null): ChargeState {
  if (!remote || remote.deleted) return 'gone';
  if (ASAAS_PAID.has(remote.status)) return 'paid';
  if (ASAAS_UNPAID.has(remote.status)) return 'pending';
  return remote.status === 'REFUNDED' ? 'refunded' : 'other';
}

type Settled = NonNullable<Awaited<ReturnType<AsaasClient['getPayment']>>> & { refunds?: Array<{ status?: string; value?: number }> | null };

/** What went back or is going back, in cents; null when the list cannot be read. */
function refundedCents(refunds: Settled['refunds']): number | null {
  if (refunds === undefined || refunds === null) return 0;
  if (!Array.isArray(refunds)) return null;
  let total = 0;
  for (const refund of refunds) {
    if (refund?.status === 'CANCELLED') continue;
    const cents = exactCents(refund?.value);
    if (cents === null) return null;
    total += cents;
  }
  return total;
}

/** More charges than this for one booking is not something to go through one by one. */
const MAX_CHARGE_PAGES = 5;

async function chargesOf(client: AsaasClient, reference: string) {
  const charges: Array<{ ref: string; state: ChargeState }> = [];
  for (let page = 0; page < MAX_CHARGE_PAGES; page++) {
    const { data, hasMore } = await client.listPayments({ externalReference: reference, offset: page * 100 });
    for (const payment of data) {
      // The caller cancels what it finds here: a charge of anything else must never get through
      if (payment.externalReference !== reference) throw new Error('asaas listed a charge of another reference');
      charges.push({ ref: payment.id, state: stateOf(payment) });
    }
    if (!hasMore) return charges;
  }
  throw new Error('asaas listed too many charges for one reference');
}

/** Where each method's net amount comes in the answer of the simulator. */
const SIMULATED = { pix: 'pix', boleto: 'bankSlip', credit_card: 'creditCard' } as const;

/** The client decides the account: the platform's, or a subaccount through `withApiKey`. */
export function asaasProvider(client: AsaasClient): PaymentProvider {
  return {
    code: ASAAS_CODE,
    capabilities: CAPABILITIES,
    createPayer: input =>
      answer(async () => {
        const customer = await client.createCustomer({
          name: input.name,
          cpfCnpj: input.document,
          email: input.email,
          mobilePhone: input.phone,
          externalReference: input.reference,
          // WorkEasy sends its own notifications
          notificationDisabled: true,
        });
        return { status: 'created' as const, ref: customer.id };
      }),
    estimateNet: ({ amountCents, method }) =>
      answer(async () => {
        const estimate = await client.simulatePayment(
          centsToReais(amountCents), BILLING_TYPE[method] as 'PIX' | 'CREDIT_CARD' | 'BOLETO',
        );
        return {
          status: 'estimated' as const,
          grossCents: exactCents(estimate.value),
          netCents: exactCents(estimate[SIMULATED[method]]?.netValue),
        };
      }),
    createCharge: input =>
      answer(async () => {
        const { share } = input;
        const payment = await client.createPayment({
          customer: input.payerRef,
          billingType: BILLING_TYPE[input.method],
          value: centsToReais(input.amountCents),
          dueDate: input.dueDate,
          description: input.description,
          externalReference: input.reference,
          split: share && buildProviderSplit({
            fixedProviderPayout: share.basis === 'fixed',
            amountCents: input.amountCents,
            platformFeeCents: input.amountCents - share.amountCents,
            providerWalletId: share.recipientRef,
            reference: input.reference,
          }).split,
        });
        return {
          status: 'created' as const,
          charge: {
            ref: payment.id,
            grossCents: exactCents(payment.value),
            netCents: exactCents(payment.netValue),
            invoiceUrl: payment.invoiceUrl ?? null,
            raw: redactAsaasPayload(payment),
          },
        };
      }),
    chargeState: ref => answer(async () => ({ status: 'known' as const, state: stateOf(await client.getPayment(ref)) })),
    settledCharge: ref =>
      answer(async () => {
        const payment: Settled | null = await client.getPayment(ref);
        if (payment && payment.id !== ref) throw new Error('asaas answered another charge');
        return {
          status: 'known' as const,
          // Exactly this one: CONFIRMED is a card not credited yet, and RECEIVED_IN_CASH never entered the account
          received: payment?.status === 'RECEIVED' && !payment.deleted,
          grossCents: exactCents(payment?.value),
          netCents: exactCents(payment?.netValue),
          refundedCents: refundedCents(payment?.refunds),
        };
      }),
    findCharges: reference => answer(async () => ({ status: 'found' as const, charges: await chargesOf(client, reference) })),
    pixCode: ref =>
      answer(async () => {
        const code = await client.getPixQrCode(ref);
        return { status: 'ready' as const, payload: code.payload, imageBase64: code.encodedImage };
      }),
    cancelCharge: ref =>
      answer(async () => {
        await client.deletePayment(ref);
        return { status: 'canceled' as const };
      }),
    refundCharge: (ref, { description }) =>
      answer(async () => {
        const payment = await client.refundPayment(ref, description);
        return { status: payment.status === 'REFUNDED' ? 'refunded' as const : 'in_progress' as const };
      }),
    createRecipient: () => Promise.resolve(unsupported(ASAAS_CODE, 'createRecipient')),
    payout: () => Promise.resolve(unsupported(ASAAS_CODE, 'payout')),
  };
}

const PIX_KEY_TYPE: Record<PixKeyType, string> = { cpf: 'CPF', cnpj: 'CNPJ', email: 'EMAIL', phone: 'PHONE', random: 'EVP' };

interface AsaasTransfer {
  id: string;
  value?: number;
  transferFee?: number;
  status?: string;
  externalReference?: string | null;
}

function transferView(transfer: AsaasTransfer, reference: string): TransferView {
  // The money of another request must never finish this one
  if (!transfer?.id || transfer.externalReference !== reference) throw new Error('asaas answered a transfer of another reference');
  return {
    status: transfer.status === 'DONE' ? 'paid' : transfer.status === 'FAILED' || transfer.status === 'CANCELLED' ? 'failed' : 'in_progress',
    ref: transfer.id,
    amountCents: exactCents(transfer.value),
    feeCents: exactCents(transfer.transferFee),
  };
}

/** `client` carries the key of the account the money leaves: the recipient's subaccount, or the platform's. */
export function asaasWallet(client: AsaasClient): RecipientWallet {
  return {
    balance: () =>
      answer(async () => {
        const cents = exactCents((await client.request<{ balance?: number }>('GET', '/finance/balance')).balance);
        if (cents === null) throw new Error('asaas answered an unreadable balance');
        return { status: 'known' as const, cents };
      }),
    transfer: async ({ amountCents, keyType, key, reference }) => {
      const outcome = await answer(async () =>
        transferView(
          await client.request<AsaasTransfer>('POST', '/transfers', {
            value: centsToReais(amountCents),
            operationType: 'PIX',
            pixAddressKey: key,
            pixAddressKeyType: PIX_KEY_TYPE[keyType],
            description: 'WorkEasy',
            externalReference: reference,
          }),
          reference,
        ));
      const cause = outcome.status === 'refused' ? outcome.cause : null;
      return cause instanceof AsaasError && outcome.status === 'refused' && /chave|pixAddressKey/i.test(cause.errors.map(e => `${e.code} ${e.description}`).join(' '))
        && cause.status === 400
        ? { ...outcome, reason: 'destination' }
        : outcome;
    },
    transferState: (ref, reference) =>
      answer(async () => transferView(await client.request<AsaasTransfer>('GET', `/transfers/${encodeURIComponent(ref)}`), reference)),
    findTransfer: (reference, since) =>
      answer(async () => {
        // One day of room: the date of Asaas is a day of Brazil
        const from = since ? `&dateCreated[ge]=${new Date(since.getTime() - 86_400_000).toISOString().slice(0, 10)}` : '';
        for (let page = 0; page < MAX_CHARGE_PAGES; page++) {
          const list = await client.request<{ data?: AsaasTransfer[]; hasMore?: boolean }>('GET', `/transfers?offset=${page * 100}&limit=100${from}`);
          if (!Array.isArray(list.data) || typeof list.hasMore !== 'boolean') throw new Error('asaas answered an unreadable list of transfers');
          const found = list.data.find(item => item.externalReference === reference);
          if (found) return transferView(found, reference);
          if (!list.hasMore) return { status: 'missing' as const };
        }
        throw new Error('asaas listed too many transfers');
      }),
  };
}
