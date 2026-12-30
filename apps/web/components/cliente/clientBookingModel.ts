// Rules of the client's booking screen in the new journey (plan SC-10), kept apart from the components so the
// tests read them directly.
import type { BookingEventRow, BookingStatus, BookingView } from '../../services/bookings';
import { isPaid, type PaymentRow } from '../../services/payments';

/** The client paid through the app, even if the money is still held. */
const wasPaid = (payments: PaymentRow[]): boolean => payments.some(p => isPaid(p) || p.status === 'held');

export type StepState = 'done' | 'current' | 'todo';

/**
 * The 5 steps (Combinado, Pago, Em andamento, Feito, Avaliado); null when the bar does not apply (still waiting,
 * canceled or with a problem). "Pago" follows the payments, not the status: the database lets a job start unpaid.
 */
export const bookingSteps = (status: BookingStatus, payments: PaymentRow[], reviewed: boolean, reviewable = false): StepState[] | null => {
  const paid = status === 'paid' || wasPaid(payments);
  const pay: StepState = paid ? 'done' : 'todo';
  switch (status) {
    case 'accepted': return ['done', paid ? 'done' : 'current', 'todo', 'todo', 'todo'];
    case 'paid': return ['done', 'done', 'todo', 'todo', 'todo'];
    case 'in_progress': return ['done', pay, 'current', 'todo', 'todo'];
    case 'completed': return ['done', pay, 'done', 'current', 'todo'];
    case 'released': return ['done', pay, 'done', 'done', reviewed ? 'done' : paid || reviewable ? 'current' : 'todo'];
    default: return null;
  }
};

/**
 * What the database takes (private.check_review): a platform booking paid through the app, or, paid straight to the
 * professional, one the client confirmed as done (DD245). Money held or refunded in the app leaves only the first way.
 */
export const canReview = (
  booking: Pick<BookingView, 'origin' | 'status' | 'client_id'>,
  payments: PaymentRow[],
  events: BookingEventRow[],
): boolean =>
  booking.origin === 'platform' &&
  (payments.some(isPaid) ||
    (booking.status === 'released' &&
      booking.client_id !== null &&
      events.some(event => event.to_status === 'released' && event.actor_id === booking.client_id) &&
      !payments.some(p => p.status === 'held' || p.status === 'refunded')));

/** Statuses in which the client may still cancel (the database has the last word). */
export const CLIENT_CANCELABLE: readonly BookingStatus[] = ['requested', 'accepted'];

/** The short number the client says to a person when asking for help. */
export const bookingNumber = (id: string): string => id.slice(0, 8).toUpperCase();

/** The database refuses a longer reason (transition_booking). */
export const REASON_MAX = 500;
