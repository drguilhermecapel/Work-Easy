// Enum values from docs/ARQUITETURA.md (database contract). Kept as literal
// unions so handlers and tests share one source of truth.

export const PAYMENT_STATUSES = [
  'pending', 'confirmed', 'received', 'held', 'released', 'refunded', 'failed', 'canceled',
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** Statuses where the money was paid: the item must not be charged again. */
export const PAID_PAYMENT_STATUSES = ['confirmed', 'received', 'held', 'released'] as const;

export const PAYMENT_METHODS = ['pix', 'credit_card', 'boleto', 'undefined'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type BookingStatus =
  | 'requested' | 'accepted' | 'paid' | 'in_progress' | 'completed' | 'released' | 'canceled' | 'disputed';

export type BookingOrigin = 'platform' | 'own';

export type SubscriptionStatus = 'pending' | 'trialing' | 'active' | 'past_due' | 'canceled';

export type PlanCode = 'free' | 'pro';

/** 'push' (device) exists since FD-09; nothing queues it until FD-10 creates the device table. */
export type NotificationChannel = 'whatsapp' | 'email' | 'push';

export type NotificationStatus = 'queued' | 'sending' | 'sent' | 'failed' | 'skipped';

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'declined' | 'expired';

/** Asaas `billingType` for each contract payment method. */
export const BILLING_TYPE: Record<PaymentMethod, 'PIX' | 'CREDIT_CARD' | 'BOLETO' | 'UNDEFINED'> = {
  pix: 'PIX',
  credit_card: 'CREDIT_CARD',
  boleto: 'BOLETO',
  undefined: 'UNDEFINED',
};
