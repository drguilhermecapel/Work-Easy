import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { atendimento as t } from '../../copy/cliente/atendimento';
import { trackStep } from '../../lib/journey';
import { canStillDispute, keptReleaseAt, transitionBooking, type BookingEventRow, type BookingView } from '../../services/bookings';
import { isPaid, type PaymentRow } from '../../services/payments';
import { COMMENT_MAX, createReview, type ReviewRow } from '../../services/reviews';
import ErrorAlert from '../ErrorAlert';
import FieldError from '../FieldError';
import Button from '../ui/Button';
import LinkButton from '../ui/LinkButton';
import { simpleInput, simpleLabel, simpleSecondaryButton } from '../ui/classes';
import { useFormFocus } from '../ui/useFormFocus';
import HumanHelpLink from './HumanHelpLink';
import { RatingInput, Stars } from './Stars';
import { formatDateTime } from './format';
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
  events: BookingEventRow[];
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
const FinishAndReview: React.FC<Props> = ({ booking, payments, events, review, publicRatings, occupationName, userId, now, onChanged }) => {
  const [mode, setMode] = useState<'ask' | 'problem'>('ask');
  const [reason, setReason] = useState('');
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  // Taps on the button with something missing: it never goes pale, it says what is missing and takes her there
  const [attempts, setAttempts] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  useFormFocus(form, false, attempts);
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
    setAttempts(0);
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
  const kept = payments.some(item => item.escrow && isPaid(item));
  const release = kept ? keptReleaseAt(booking, events) : null;

  if (booking.status === 'completed') {
    if (mode === 'problem') {
      if (!canStillDispute(booking, now, kept)) {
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
      const wrong = attempts > 0 && short;
      return (
        <section aria-labelledby="servico-problema" className="space-y-3">
          <h2 id="servico-problema" ref={headingRef} tabIndex={-1} className="text-lg font-bold text-gray-800">{t.problema}</h2>
          <p className="text-base text-gray-700">{t.problemaTexto}</p>
          <form
            ref={form}
            className="space-y-3"
            noValidate
            onSubmit={event => {
              event.preventDefault();
              if (busy) return;
              if (short) return setAttempts(count => count + 1);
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
                aria-invalid={wrong ? true : undefined}
                aria-describedby={wrong ? 'problema-motivo-erro' : undefined}
                value={reason}
                onChange={e => setReason(e.target.value)}
              />
              {wrong && <FieldError id="problema-motivo-erro">{t.problemaFalta}</FieldError>}
            </div>
            <ErrorAlert error={error} />
            <Button type="submit" variant="danger" className="w-full min-h-12! text-base" disabled={busy}>
              {busy ? t.problemaEnviando : t.problemaEnviar}
            </Button>
          </form>
          <LinkButton onClick={() => { setError(null); setAttempts(0); setMode('ask'); }} disabled={busy}>{t.voltar}</LinkButton>
        </section>
      );
    }
    return (
      <section aria-labelledby="servico-feito" className="space-y-3">
        <h2 id="servico-feito" ref={headingRef} tabIndex={-1} className="text-lg font-bold text-gray-800">{t.foiFeitoTitulo}</h2>
        <p className="text-base text-gray-700">{t.foiFeitoTexto}</p>
        {kept && <p className="text-base text-gray-700">{t.foiFeitoRetido}</p>}
        {release && <p className="text-base font-semibold text-gray-800">{t.foiFeitoPrazo(formatDateTime(release))}</p>}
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

  if (!canReview(booking, payments, events)) {
    return (
      <section aria-labelledby="servico-concluido" className="space-y-3">
        <h2 id="servico-concluido" className="text-lg font-bold text-gray-800">{t.concluidoTitulo}</h2>
        <p className="text-base text-gray-700">{t.semAvaliar}</p>
        {again}
      </section>
    );
  }

  return (
    <section aria-labelledby="servico-avaliar" className="space-y-3">
      <h2 id="servico-avaliar" className="text-lg font-bold text-gray-800">{t.avaliarTitulo}</h2>
      <form
        ref={form}
        className="space-y-3"
        noValidate
        onSubmit={event => {
          event.preventDefault();
          if (busy) return;
          if (rating < 1) return setAttempts(count => count + 1);
          void run(() => createReview({ bookingId: booking.id, clientId: userId, rating, comment }), t.notaEnviada, 'avaliado');
        }}
      >
        <RatingInput name="nota-servico" value={rating} onChange={setRating} disabled={busy} error={attempts > 0 && rating < 1 ? t.notaFalta : null} />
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
        <Button type="submit" variant="simple" disabled={busy}>{busy ? t.enviando : t.enviar}</Button>
      </form>
      {again}
    </section>
  );
};

export default FinishAndReview;
