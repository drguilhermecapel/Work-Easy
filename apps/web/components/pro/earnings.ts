import type { BookingView } from '../../services/proAgenda';
import type { EarningPaymentRow } from '../../services/charges';

// Plan QT-11: what the person has to receive and what already came in. Pure, so every state is tested without a screen.

export type EarningState = 'esperando' | 'pago' | 'recebido' | 'devolvido' | 'problema';

export interface Earning {
  id: string;
  bookingId: string | null;
  quoteId: string | null;
  chargedCents: number;
  feeCents: number;
  /** What is left for the person, before the fee of the payment (see `tariff`). */
  netCents: number;
  /** Without commission the fee of the payment comes out of the person's part (_shared/split.ts). */
  tariff: boolean;
  state: EarningState;
  /** Day the money came in, when it did. */
  receivedAt: string | null;
  /** Calendar day a paid value is expected in the account, when the provider of payments said it. */
  expectedOn: string | null;
  at: string;
}

type Booking = Pick<BookingView, 'id' | 'origin' | 'status' | 'price_cents' | 'platform_fee_cents' | 'period' | 'created_at'>;

const STATES: Record<EarningPaymentRow['status'], EarningState | null> = {
  pending: 'esperando',
  confirmed: 'pago',
  held: 'pago',
  received: 'recebido',
  released: 'recebido',
  refunded: 'devolvido',
  // Nobody paid: there is nothing to tell here, and the charge is still in "Cobranças"
  failed: null,
  canceled: null,
};

const earning = (chargedCents: number, feeCents: number) => ({ chargedCents, feeCents, netCents: chargedCents - feeCents, tariff: feeCents === 0 });

/** One line per job, newest first: the payments, and the booked jobs the client has not started to pay yet. */
export const listEarnings = (payments: readonly EarningPaymentRow[], bookings: readonly Booking[], now: number): Earning[] => {
  const disputed = new Set(bookings.filter(item => item.status === 'disputed').map(item => item.id));
  const lines: Earning[] = payments.flatMap(row => {
    const state = STATES[row.status];
    if (!state) return [];
    return [{
      id: row.id,
      bookingId: row.booking_id,
      quoteId: row.quote_id,
      ...earning(row.amount_cents, row.platform_fee_cents),
      state: state !== 'devolvido' && row.booking_id && disputed.has(row.booking_id) ? 'problema' : state,
      // The day the money reached the account; a card payment is received weeks after it was made. Noon UTC keeps the day
      receivedAt: state !== 'recebido' ? null : row.expected_credit_on ? `${row.expected_credit_on}T12:00:00Z` : row.received_at,
      expectedOn: state === 'pago' ? row.expected_credit_on ?? null : null,
      at: row.received_at ?? row.created_at,
    }];
  });
  const listed = new Set(lines.map(item => item.bookingId));
  for (const item of bookings) {
    // An accepted job whose hour is gone was not paid in the app: counting it would promise money that may never come
    if (item.origin !== 'platform' || item.status !== 'accepted' || item.price_cents <= 0 || item.period.end.getTime() <= now || listed.has(item.id)) continue;
    lines.push({
      id: `booking-${item.id}`,
      bookingId: item.id,
      quoteId: null,
      ...earning(item.price_cents, item.platform_fee_cents),
      state: 'esperando',
      receivedAt: null,
      expectedOn: null,
      at: item.created_at,
    });
  }
  return lines.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
};

/** Refunds and jobs with an open problem count in neither total. */
export const earningTotals = (lines: readonly Earning[], monthStart: Date) => {
  const sum = (items: readonly Earning[]) => items.reduce((total, item) => total + item.netCents, 0);
  return {
    toReceive: sum(lines.filter(item => item.state === 'esperando' || item.state === 'pago')),
    receivedThisMonth: sum(lines.filter(item => item.state === 'recebido' && item.receivedAt !== null && Date.parse(item.receivedAt) >= monthStart.getTime())),
  };
};

/** asaas-onboard takes over a reservation stuck in `creating` after this long (5 minutes). */
const CREATING_RESUME_AFTER_MS = 5 * 60 * 1000;

export type AccountState = 'none' | 'stuck' | 'creating' | 'active' | 'help';

export const accountState = (account: { status: string | null; created_at: string | null } | null, now: number): AccountState => {
  if (!account?.status) return 'none';
  if (account.status === 'active') return 'active';
  if (account.status !== 'creating') return 'help';
  return account.created_at && now - Date.parse(account.created_at) > CREATING_RESUME_AFTER_MS ? 'stuck' : 'creating';
};
