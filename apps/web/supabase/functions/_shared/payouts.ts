// Transfers to a Pix key (provider_payouts), shared by provider-payout (the balance of the own account, DD226) and
// held-payouts (the payments kept in the platform's account, DD240).
//
// Asaas takes no idempotency key and its first answer is not a confirmation. So the request is opened in the database
// before the money moves, only who opened it sends the transfer, and it never sends twice: an answer that did not come
// is looked up by the reference, and the request is given up only when the whole list was read without it.
import { isFailure, type PixKeyType, type RecipientWallet, type TransferView } from './payment-provider/contract.ts';

export interface Payout {
  id: string;
  amount_cents: number;
  fee_cents: number | null;
  key_type: PixKeyType;
  key_mask: string;
  provider_ref: string | null;
  status: 'requested' | 'sent' | 'paid' | 'failed';
  failure_reason: 'key' | 'refused' | 'returned' | 'not_sent' | 'charge' | null;
  created_at: string;
  finished_at: string | null;
}

export interface PayoutRecorder {
  record(id: string, status: 'sent' | 'paid' | 'failed', ref: string | null, feeCents: number | null, reason: Payout['failure_reason']): Promise<Payout>;
}

interface PayoutWork {
  now(): Date;
  logError(error: unknown): void;
  store: PayoutRecorder;
}

/** Longer than any call that may still be running: before this, a transfer that is not listed may still appear. */
export const GIVE_UP_MS = 15 * 60_000;

export const payoutReference = (id: string) => `payout:${id}`;

const follow = (deps: PayoutWork, id: string, seen: TransferView): Promise<Payout> =>
  deps.store.record(id, seen.status === 'in_progress' ? 'sent' : seen.status, seen.ref, seen.feeCents, seen.status === 'failed' ? 'returned' : null);

/** Brings an open request up to date. A doubt leaves it as it is: it is asked again on the next visit. */
export async function refreshPayout(deps: PayoutWork, wallet: RecipientWallet, payout: Payout): Promise<Payout> {
  if (payout.status !== 'requested' && payout.status !== 'sent') return payout;
  const reference = payoutReference(payout.id);
  if (payout.provider_ref) {
    const seen = await wallet.transferState(payout.provider_ref, reference);
    if (!isFailure(seen)) return await follow(deps, payout.id, seen);
    deps.logError(seen.cause);
    return payout;
  }
  const found = await wallet.findTransfer(reference, new Date(payout.created_at));
  if (isFailure(found)) {
    deps.logError(found.cause);
    return payout;
  }
  if (found.status !== 'missing') return await follow(deps, payout.id, found);
  if (deps.now().getTime() - Date.parse(payout.created_at) < GIVE_UP_MS) return payout;
  return await deps.store.record(payout.id, 'failed', null, null, 'not_sent');
}

/** Moves the money of a request this call has just opened. */
export async function sendPayout(deps: PayoutWork, wallet: RecipientWallet, payout: Payout, key: string): Promise<Payout> {
  const outcome = await wallet.transfer({
    amountCents: payout.amount_cents, keyType: payout.key_type, key, reference: payoutReference(payout.id),
  });
  if (!isFailure(outcome)) return await follow(deps, payout.id, outcome);
  // Without an answer the money may be on its way: the request stays open and is looked up later
  deps.logError(outcome.cause);
  if (outcome.status !== 'refused') return payout;
  return await deps.store.record(payout.id, 'failed', null, null, outcome.reason === 'destination' ? 'key' : 'refused');
}
