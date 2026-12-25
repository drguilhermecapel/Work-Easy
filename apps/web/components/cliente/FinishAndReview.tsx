import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { atendimento as t } from '../../copy/cliente/atendimento';
import { trackStep } from '../../lib/journey';
import { canStillDispute, transitionBooking, type BookingView } from '../../services/bookings';
import type { PaymentRow } from '../../services/payments';
import { COMMENT_MAX, createReview, type ReviewRow } from '../../services/reviews';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import LinkButton from '../ui/LinkButton';
import { simpleInput, simpleLabel, simpleSecondaryButton } from '../ui/classes';
import HumanHelpLink from './HumanHelpLink';
import { RatingInput, Stars } from './Stars';
import { REASON_MAX, bookingNumber, canReview } from './clientBookingModel';

const MIN_REASON = 5;

/** A review already sent, in whatever status the booking is. */
export const SentReview: React.FC<{ review: ReviewRow }> = ({ review }) => (
  <div className="space-y-2">
    <Stars value={review.rating} />
    {review.comment && <p className="text-base text-gray-700 whitespace-pre-line break-words">{review.comment}</p>}
    {!review.published && <p className="text-base text-gray-600">{t.notaPrivada}</p>}
  </div>
);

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
}

/** The end of a booking in one place (plan SC-10): confirm it was done, or say there was a problem; stars; call again. */
const FinishAndReview: React.FC<Props> = ({ booking, payments, review, publicRatings, occupationName, userId, now, onChanged }) => {
  const [mode, setMode] = useState<'ask' | 'problem'>('ask');
  const [reason, setReason] = useState('');
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);

  // The tapped button leaves the screen when the question changes: focus follows to the new heading
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lastMode = useRef(mode);
  useEffect(() => {
    if (lastMode.current === mode) return;
    lastMode.current = mode;
    headingRef.current?.focus();
  }, [mode]);

  const run = async (action: () => Promise<unknown>, message: string, step?: 'confirmado' | 'avaliado') => {
    setBusy(true);
    setError(null);
    try {
      await action();
      if (step) trackStep('contratar', step, 'done', { hasAccount: true, uiVersion: 'nova' });
      onChanged(message);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const number = bookingNumber(booking.id);

  if (booking.status === 'completed') {
    if (mode === 'problem') {
      if (!canStillDispute(booking, now)) {
        return (
          <section aria-labelledby="servico-problema" className="space-y-3">
            <h2 id="servico-problema" ref={headingRef} tabIndex={-1} className="text-lg font-bold text-gray-800">{t.problema}</h2>
            <p className="text-base text-gray-700">{t.problemaPrazo}</p>
            <HumanHelpLink occupationName={occupationName} number={number} />
            <LinkButton onClick={() => setMode('ask')}>{t.voltar}</LinkButton>
          </section>
        );
      }
      const short = reason.trim().length < MIN_REASON;
      return (
        <section aria-labelledby="servico-problema" className="space-y-3">
          <h2 id="servico-problema" ref={headingRef} tabIndex={-1} className="text-lg font-bold text-gray-800">{t.problema}</h2>
          <p className="text-base text-gray-700">{t.problemaTexto}</p>
          <form
            className="space-y-3"
            noValidate
            onSubmit={event => {
              event.preventDefault();
              if (short || busy) return;
              void run(() => transitionBooking(booking.id, 'disputed', reason, 'completed'), t.problemaFeito);
            }}
          >
            <div>
              <label htmlFor="problema-motivo" className={simpleLabel}>{t.problemaRotulo}</label>
              <textarea
                id="problema-motivo"
                rows={4}
                maxLength={REASON_MAX}
                className={simpleInput}
                value={reason}
                onChange={e => setReason(e.target.value)}
              />
            </div>
            <ErrorAlert error={error} />
            <Button type="submit" variant="danger" className="w-full min-h-12! text-base" disabled={busy || short}>
              {busy ? t.problemaEnviando : t.problemaEnviar}
            </Button>
          </form>
          <LinkButton onClick={() => { setError(null); setMode('ask'); }} disabled={busy}>{t.voltar}</LinkButton>
        </section>
      );
    }
    return (
      <section aria-labelledby="servico-feito" className="space-y-3">
        <h2 id="servico-feito" ref={headingRef} tabIndex={-1} className="text-lg font-bold text-gray-800">{t.foiFeitoTitulo}</h2>
        <p className="text-base text-gray-700">{t.foiFeitoTexto}</p>
        <ErrorAlert error={error} />
        <Button
          variant="simple"
          disabled={busy}
          onClick={() => void run(() => transitionBooking(booking.id, 'released', undefined, 'completed'), t.confirmado, 'confirmado')}
        >
          {busy ? t.confirmando : t.sim}
        </Button>
        <Button variant="simpleSecondary" disabled={busy} onClick={() => { setError(null); setMode('problem'); }}>
          {t.problema}
        </Button>
      </section>
    );
  }

  if (booking.status !== 'released') return null;

  const again = booking.counterpart_slug ? (
    <Link to={`/p/${booking.counterpart_slug}`} className={simpleSecondaryButton}>{t.chamarDeNovo}</Link>
  ) : null;

  if (review) {
    return (
      <section aria-labelledby="servico-avaliado" className="space-y-3">
        <h2 id="servico-avaliado" className="text-lg font-bold text-gray-800">{t.obrigado}</h2>
        <SentReview review={review} />
        {again}
      </section>
    );
  }

  if (!canReview(booking, payments)) {
    return (
      <section aria-labelledby="servico-concluido" className="space-y-3">
        <h2 id="servico-concluido" className="text-lg font-bold text-gray-800">{t.avaliarTitulo}</h2>
        <p className="text-base text-gray-700">{t.semAvaliar}</p>
        {again}
      </section>
    );
  }

  return (
    <section aria-labelledby="servico-avaliar" className="space-y-3">
      <h2 id="servico-avaliar" className="text-lg font-bold text-gray-800">{t.avaliarTitulo}</h2>
      <form
        className="space-y-3"
        noValidate
        onSubmit={event => {
          event.preventDefault();
          if (rating < 1 || busy) return;
          void run(() => createReview({ bookingId: booking.id, clientId: userId, rating, comment }), t.obrigado, 'avaliado');
        }}
      >
        <RatingInput name="nota-servico" value={rating} onChange={setRating} disabled={busy} />
        <div>
          <label htmlFor="nota-comentario" className={simpleLabel}>{t.comentario}</label>
          <textarea
            id="nota-comentario"
            rows={3}
            maxLength={COMMENT_MAX}
            className={simpleInput}
            value={comment}
            onChange={e => setComment(e.target.value)}
          />
        </div>
        {publicRatings === false && <p className="text-base text-gray-600">{t.notaPrivada}</p>}
        <ErrorAlert error={error} />
        <Button type="submit" variant="simple" disabled={busy || rating < 1}>{busy ? t.enviando : t.enviar}</Button>
      </form>
      {again}
    </section>
  );
};

export default FinishAndReview;
