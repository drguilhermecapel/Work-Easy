import type { BookingStatus } from '../../services/bookings';

/**
 * Plan decision 22 (QT-09): who works starts only after the client pays in the app. It also protects the payment itself:
 * payments-create charges an accepted booking only, so starting earlier would close the way to pay. The professional's
 * own clients and a price of zero have nothing to wait for, and neither has a professional who cannot be paid in the
 * app yet (`receives` false): the client has no way to pay them there.
 */
export const waitsForPayment = (booking: { origin: 'platform' | 'own'; price_cents: number; status: BookingStatus }, receives = true): boolean =>
  receives && booking.origin === 'platform' && booking.price_cents > 0 && booking.status === 'accepted';
