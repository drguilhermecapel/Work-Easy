import React, { useState } from 'react';
import { atendimento as t } from '../../copy/cliente/atendimento';
import { usePolling } from '../../lib/usePolling';
import { transitionBooking, type BookingView } from '../../services/bookings';
import type { PaymentRow } from '../../services/payments';
import type { ReviewRow } from '../../services/reviews';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import ConfirmDialog from '../ui/ConfirmDialog';
import LinkButton from '../ui/LinkButton';
import { cardClassRoomy, simpleInput, simpleLabel } from '../ui/classes';
import BookingProgress from './BookingProgress';
import FinishAndReview, { SentReview } from './FinishAndReview';
import HumanHelpLink from './HumanHelpLink';
import { CLIENT_CANCELABLE, REASON_MAX, bookingNumber } from './clientBookingModel';

interface Props {
  booking: BookingView;
  payments: PaymentRow[];
  review: ReviewRow | null;
  /** From the occupation's rules: false = ratings are not shown publicly; undefined = unknown. */
  publicRatings: boolean | undefined;
  occupationName: string;
  userId: string;
  /** Reference time taken when the data was read (keeps render pure). */
  now: number;
  onChanged: (message: string) => void;
  /** Reads the booking again, without a message. */
  onRefresh: () => void;
}

/** What only the provider can change: the screen looks by itself while it waits. */
const WAITING: readonly BookingView['status'][] = ['requested', 'paid', 'in_progress'];

/**
 * The client's booking in the new journey (plan SC-10): the steps, one main action per state, "Tive um problema"
 * until the end, and cancelling under "Mais opções". While accepted, the payment panel below is the main action.
 */
const ClientBookingFlow: React.FC<Props> = ({ booking, payments, review, publicRatings, occupationName, userId, now, onChanged, onRefresh }) => {
  const [more, setMore] = useState(false);
  const [asking, setAsking] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const number = bookingNumber(booking.id);
  const status = booking.status;
  const [reason, setReason] = useState('');
  usePolling(onRefresh, { enabled: WAITING.includes(status), intervalMs: 20_000, slowAfterMs: 600_000, slowIntervalMs: 60_000 });
  const cancelable = CLIENT_CANCELABLE.includes(status);

  const cancel = async () => {
    setBusy(true);
    setError(null);
    try {
      const { notice } = await transitionBooking(booking.id, 'canceled', reason, status);
      setAsking(false);
      onChanged(notice ? `${t.cancelado2} ${t.cancelarPixAberto}` : t.cancelado2);
    } catch (err) {
      setAsking(false);
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  let main: React.ReactNode = null;
  if (status === 'requested') main = <p className="text-base text-gray-700">{t.esperando}</p>;
  else if (status === 'canceled') main = <p className="text-base text-gray-700">{t.cancelado}</p>;
  else if (status === 'disputed') {
    main = (
      <div className="space-y-3">
        <p className="text-base text-gray-700">{t.comProblema}</p>
        <HumanHelpLink occupationName={occupationName} number={number} />
      </div>
    );
  } else if (status === 'paid' || status === 'in_progress') {
    main = (
      <div className="space-y-3">
        <p className="text-base text-gray-700">{status === 'paid' ? t.pago : t.andamento}</p>
        <Button variant="simpleSecondary" aria-expanded={helpOpen} aria-controls="atendimento-ajuda" onClick={() => setHelpOpen(!helpOpen)}>
          {t.problema}
        </Button>
        {helpOpen && (
          <div id="atendimento-ajuda" className="space-y-3">
            <p className="text-base text-gray-700">{t.problemaAntes}</p>
            <HumanHelpLink occupationName={occupationName} number={number} />
          </div>
        )}
      </div>
    );
  } else if (status === 'completed' || status === 'released') {
    main = (
      <FinishAndReview
        booking={booking}
        payments={payments}
        review={review}
        publicRatings={publicRatings}
        occupationName={occupationName}
        userId={userId}
        now={now}
        onChanged={onChanged}
      />
    );
  }

  return (
    <div className={`${cardClassRoomy} space-y-4`}>
      <BookingProgress status={status} payments={payments} reviewed={review !== null} />
      {main}
      {review && status !== 'released' && (
        <section aria-labelledby="sua-nota" className="space-y-2">
          <h2 id="sua-nota" className="text-base font-semibold text-gray-800">{t.suaNota}</h2>
          <SentReview review={review} />
        </section>
      )}
      <ErrorAlert error={error} />
      {cancelable && (
        <div className="space-y-2">
          <LinkButton onClick={() => setMore(!more)} aria-expanded={more} aria-controls="atendimento-mais-opcoes">
            {t.maisOpcoes}
          </LinkButton>
          {more && (
            <div id="atendimento-mais-opcoes">
              <Button variant="danger" className="w-full min-h-12! text-base" onClick={() => setAsking(true)} disabled={busy}>
                {t.cancelar}
              </Button>
            </div>
          )}
        </div>
      )}
      <ConfirmDialog
        open={asking}
        title={t.cancelarTitulo}
        confirmLabel={t.cancelarSim}
        cancelLabel={t.cancelarNao}
        danger
        busy={busy}
        onConfirm={() => void cancel()}
        onCancel={() => setAsking(false)}
      >
        <p>{t.cancelarConsequencia[status]}</p>
        <label htmlFor="cancelar-motivo" className={`${simpleLabel} mt-3`}>{t.cancelarMotivo}</label>
        <textarea id="cancelar-motivo" rows={2} maxLength={REASON_MAX} className={simpleInput} value={reason} onChange={e => setReason(e.target.value)} />
      </ConfirmDialog>
    </div>
  );
};

export default ClientBookingFlow;
