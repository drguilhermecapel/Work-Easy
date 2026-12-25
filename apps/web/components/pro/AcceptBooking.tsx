import React from 'react';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { pedidos as t } from '../../copy/trabalho/pedidos';
import { previewBookingFee } from '../../services/serviceCommission';

interface Props {
  booking: { id: string; price_cents: number };
  className: string;
  disabled?: boolean;
  onAccept: () => void;
  children: React.ReactNode;
  /** The new screen (plan QT-09): the money comes first, in large text and everyday words. */
  simple?: boolean;
}

/** An unsuccessful fee read must not look like a zero commission. Refusal remains available. */
const AcceptBooking: React.FC<Props> = ({ booking, className, disabled, onAccept, children, simple = false }) => {
  const { data: fee, loading, reload } = useAsync(
    () => previewBookingFee(booking.id),
    `${booking.id}:${booking.price_cents}`,
    { keepDataOnError: false },
  );
  const size = simple ? 'text-base' : 'text-sm';
  if (loading) return <p role="status" className={`${size} text-gray-600`}>{simple ? t.vendoValor : 'Consultando a comissão…'}</p>;
  if (fee === undefined || !Number.isSafeInteger(fee) || fee < 0 || fee > booking.price_cents) {
    return (
      <div role="alert" className={`${size} text-gray-700`}>
        {simple ? t.semValor : 'Não foi possível verificar a comissão.'}{' '}
        <button type="button" className={`font-semibold text-primary underline ${simple ? 'min-h-11' : ''}`.trim()} onClick={reload}>
          {simple ? t.verValor : 'Consultar novamente'}
        </button>
      </div>
    );
  }
  return (
    <>
      {simple ? (
        <div>
          <p className="text-xl font-bold text-gray-900">{fee > 0 ? t.recebe(formatCents(booking.price_cents - fee)) : t.clientePaga(formatCents(booking.price_cents))}</p>
          {booking.price_cents > 0 && <p className="text-base text-gray-600">{fee > 0 ? t.comissao(formatCents(fee)) : t.tarifa}</p>}
        </div>
      ) : (
        <p className="w-full text-sm text-gray-700">
          {fee === 0 ? 'Sem comissão do WorkEasy.' : (
            <>Comissão de {formatCents(fee)} · Repasse de <strong>{formatCents(booking.price_cents - fee)}</strong>.</>
          )}
        </p>
      )}
      <button type="button" className={className} disabled={disabled} onClick={onAccept}>{children}</button>
    </>
  );
};

export default AcceptBooking;
