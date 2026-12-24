import React, { useEffect, useRef, useState } from 'react';
import { combinado as t } from '../../copy/cliente/combinado';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { AGREED_STATUSES, getBookingAddress, getCounterpartPhone, type BookingView } from '../../services/bookings';
import LinkButton from '../ui/LinkButton';
import { cardClassRoomy } from '../ui/classes';
import BookingAddressSheet from './BookingAddressSheet';
import ContactBlock from './ContactBlock';
import { formatPeriod } from './format';

/**
 * Plan SC-08: "O combinado" (who, when, where, how much) and the contact block of a booking, for either side.
 * Address and phone are best-effort reads: the database decides who sees them.
 */
const BookingAgreement: React.FC<{
  booking: BookingView;
  occupationName: string;
  /** Show nothing until there is an address (a provider outside the new journey sees only what a client filled in). */
  requireAddress?: boolean;
}> = ({ booking, occupationName, requireAddress = false }) => {
  const applies = !!booking.role && booking.origin === 'platform' && AGREED_STATUSES.includes(booking.status);
  const extras = useAsync(async () => {
    if (!applies) return { address: null, phone: null };
    const [address, phone] = await Promise.all([
      getBookingAddress(booking.id).catch(() => null),
      getCounterpartPhone(booking).catch(() => null),
    ]);
    return { address, phone };
  }, `combinado:${booking.id}`);
  // Read again when the status changes, keeping what is on screen: the payment may land while the address is typed
  const { reload } = extras;
  const read = useRef(booking.status);
  useEffect(() => {
    if (read.current === booking.status) return;
    read.current = booking.status;
    reload();
  }, [booking.status, reload]);
  const [editing, setEditing] = useState(false);
  if (!applies || !booking.role) return null;
  if (extras.loading && !extras.data) return null;

  const address = extras.data?.address ?? null;
  if (requireAddress && !address) return null;
  const isClient = booking.role === 'client';
  // The client is asked for the address while it is missing; the database refuses a change once the job starts
  const asking = isClient && booking.status !== 'in_progress' && (editing || !address);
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
              {address ? (
                <>
                  {address.street}, {address.number}
                  {address.complement && <span className="block">{t.enderecoComplemento(address.complement)}</span>}
                  {address.reference && <span className="block">{t.enderecoReferencia(address.reference)}</span>}
                </>
              ) : (
                t.semEndereco
              )}
            </dd>
          </div>
          {booking.price_cents > 0 && (
            <div>
              <dt className="text-gray-500">{t.quanto}</dt>
              <dd className="text-gray-900 font-semibold">{formatCents(booking.price_cents)}</dd>
            </div>
          )}
        </dl>
        {isClient && address && !asking && (address.editable ? (
          <LinkButton onClick={() => setEditing(true)}>{t.mudar}</LinkButton>
        ) : (
          <p className="text-sm text-gray-600">{t.travado}</p>
        ))}
      </section>
      {asking && (
        <div className={cardClassRoomy}>
          <BookingAddressSheet
            bookingId={booking.id}
            initial={address}
            onSaved={() => {
              setEditing(false);
              extras.reload();
            }}
            onSkip={address ? () => setEditing(false) : undefined}
          />
        </div>
      )}
      <div className={cardClassRoomy}>
        <ContactBlock phone={extras.data?.phone ?? null} role={booking.role} occupationName={occupationName} when={when} />
      </div>
    </>
  );
};

export default BookingAgreement;
