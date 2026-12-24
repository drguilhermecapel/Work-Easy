import { invokeFunction } from './client';
import { guard } from './proErrors';

// Plan QT-12: the balance of the receiving account and the way out of it. The whole Pix key goes to the server once and
// never comes back: the app shows the mask.

export const PIX_KEY_TYPES = ['cpf', 'phone', 'email', 'random', 'cnpj'] as const;
export type PixKeyType = (typeof PIX_KEY_TYPES)[number];

export interface Payout {
  id: string;
  amount_cents: number;
  fee_cents: number | null;
  key_type: PixKeyType;
  key_mask: string;
  status: 'requested' | 'sent' | 'paid' | 'failed';
  failure_reason: 'key' | 'refused' | 'returned' | 'not_sent' | null;
  created_at: string;
  finished_at: string | null;
}

export interface PayoutSummary {
  available_cents: number;
  /** Paid jobs that are not finished: it stays in the account until then. */
  held_cents: number;
  key: { type: PixKeyType; mask: string; usable_at: string; ready: boolean } | null;
  last: Payout | null;
}

const ask = (body: Record<string, unknown>) => guard(async () => invokeFunction<PayoutSummary>('provider-payout', body));

export const getPayoutSummary = () => ask({ action: 'summary' });

export const savePixKey = (type: PixKeyType, key: string) => ask({ action: 'save_key', key_type: type, key });

/** The same `requestId` never sends the money twice, so a tap without an answer may be repeated. */
export const requestPayout = (requestId: string) => ask({ action: 'request', request_id: requestId });

export const isOpen = (payout: Payout | null) => payout?.status === 'requested' || payout?.status === 'sent';
