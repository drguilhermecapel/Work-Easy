import React from 'react';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { previewBookingFee } from '../../services/serviceCommission';

interface Props {
  booking: { id: string; price_cents: number };
  className: string;
  disabled?: boolean;
  onAccept: () => void;
  children: React.ReactNode;
}

/** An unsuccessful fee read must not look like a zero commission. Refusal remains available. */
const AcceptBooking: React.FC<Props> = ({ booking, className, disabled, onAccept, children }) => {
  const { data: fee, loading, reload } = useAsync(
    () => previewBookingFee(booking.id),
    `${booking.id}:${booking.price_cents}`,
    { keepDataOnError: false },
  );
  if (loading) return <p role="status" className="text-sm text-gray-600">Consultando a comissão…</p>;
  if (fee === undefined || !Number.isSafeInteger(fee) || fee < 0 || fee > booking.price_cents) {
    return (
      <div role="alert" className="text-sm text-gray-700">
        Não foi possível verificar a comissão.{' '}
        <button type="button" className="font-semibold text-primary underline" onClick={reload}>Consultar novamente</button>
      </div>
    );
  }
  return (
    <>
      <p className="w-full text-sm text-gray-700">
        {fee === 0 ? 'Sem comissão do Work Easy.' : (
          <>Comissão de {formatCents(fee)} · Repasse de <strong>{formatCents(booking.price_cents - fee)}</strong>.</>
        )}
      </p>
      <button type="button" className={className} disabled={disabled} onClick={onAccept}>{children}</button>
    </>
  );
};

export default AcceptBooking;
