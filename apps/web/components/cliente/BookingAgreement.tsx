import React, { useEffect, useRef } from 'react';
import { combinado as t } from '../../copy/cliente/combinado';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { AGREED_STATUSES, getBookingAddress, getCounterpartPhone, type BookingView } from '../../services/bookings';
import { cardClassRoomy } from '../ui/classes';
import ContactBlock from './ContactBlock';
import { formatPeriod } from './format';

/**
 * Plan SC-08: "O combinado" (who, when, where, how much) and the contact of the client, on the old page of who works.
 * The simple pages have components/pro/WorkBooking.tsx and ClientBooking.tsx. Nothing shows until the client told the
 * address. Address and phone are best-effort reads: the database decides who sees them.
 */
const BookingAgreement: React.FC<{ booking: BookingView; occupationName: string }> = ({ booking, occupationName }) => {
  const applies = booking.role === 'provider' && booking.origin === 'platform' && AGREED_STATUSES.includes(booking.status);
  const extras = useAsync(async () => {
    if (!applies) return { address: null, phone: null };
    const [address, phone] = await Promise.all([
      getBookingAddress(booking.id).catch(() => null),
      getCounterpartPhone(booking).catch(() => undefined),
    ]);
    return { address, phone };
  }, `combinado:${booking.id}`);
  // Read again when the status changes, keeping what is on screen
  const { reload } = extras;
  const read = useRef(booking.status);
  useEffect(() => {
    if (read.current === booking.status) return;
    read.current = booking.status;
    reload();
  }, [booking.status, reload]);
  const address = extras.data?.address;
  if (!applies || !address) return null;
  const when = formatPeriod(booking.when);

  return (
    <>
      <section aria-labelledby="combinado-titulo" className={`${cardClassRoomy} space-y-3`}>
        <h2 id="combinado-titulo" className="text-lg font-bold text-gray-900">{t.combinadoTitulo}</h2>
        <dl className="space-y-2 text-base">
          {booking.counterpart_name && (
            <div>
              <dt className="text-gray-500">{t.quem}</dt>
              <dd className="text-gray-900 break-words">{booking.counterpart_name}</dd>
            </div>
          )}
          <div>
            <dt className="text-gray-500">{t.quandoRotulo}</dt>
            <dd className="text-gray-900">{when}</dd>
          </div>
          <div>
            <dt className="text-gray-500">{t.onde}</dt>
            <dd className="text-gray-900 break-words">
              {address.street}, {address.number}
              {address.complement && <span className="block">{t.enderecoComplemento(address.complement)}</span>}
              {address.reference && <span className="block">{t.enderecoReferencia(address.reference)}</span>}
            </dd>
          </div>
          {booking.price_cents > 0 && (
            <div>
              <dt className="text-gray-500">{t.quanto}</dt>
              <dd className="text-gray-900 font-semibold">{formatCents(booking.price_cents)}</dd>
            </div>
          )}
        </dl>
      </section>
      <div className={cardClassRoomy}>
        <ContactBlock phone={extras.data?.phone} occupationName={occupationName} when={when} />
      </div>
    </>
  );
};

export default BookingAgreement;
