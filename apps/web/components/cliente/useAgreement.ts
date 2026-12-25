import { useEffect, useRef } from 'react';
import { useAsync } from '../../lib/useAsync';
import { AGREED_STATUSES, getBookingAddress, getCounterpartPhone, type BookingAddress, type BookingView } from '../../services/bookings';

interface Agreement {
  /** null = not told yet; undefined = it could not be read. */
  address: BookingAddress | null | undefined;
  phone: string | null | undefined;
}

/** Both sides agreed and the job is still ahead or on: address and contact apply (plan SC-08). */
export const isAgreed = (booking: BookingView): boolean =>
  !!booking.role && booking.origin === 'platform' && AGREED_STATUSES.includes(booking.status);

/** Address and phone of an agreed booking, for both sides. The database decides who may read them; a failure never blocks the screen. */
export const useAgreement = (booking: BookingView) => {
  const agreed = isAgreed(booking);
  const result = useAsync<Agreement>(async () => {
    if (!agreed) return { address: null, phone: null };
    const [address, phone] = await Promise.all([
      getBookingAddress(booking.id).catch(() => undefined),
      getCounterpartPhone(booking).catch(() => undefined),
    ]);
    return { address, phone };
  }, `combinado:${booking.id}`);
  // Read again when the status changes, keeping what is on screen: the payment may land while the address is typed
  const { reload } = result;
  const read = useRef(booking.status);
  useEffect(() => {
    if (read.current === booking.status) return;
    read.current = booking.status;
    reload();
  }, [booking.status, reload]);
  return result;
};
