import AsaasFinancialNotice from '../AsaasFinancialNotice';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarX, Car, ChevronLeft, LifeBuoy, ListChecks } from 'lucide-react';
import { findOccupation } from '../../catalog';
import { atendimento as t } from '../../copy/cliente/atendimento';
import { combinado } from '../../copy/cliente/combinado';
import { pagamento } from '../../copy/cliente/pagamento';
import { focusOnMount } from '../../lib/focusOnMount';
import { formatCents } from '../../lib/money';
import { requestPath } from '../../lib/requestEntry';
import { usePolling } from '../../lib/usePolling';
import { useRideNetwork } from '../../lib/useRideNetwork';
import { transitionBooking, type BookingEventRow, type BookingView } from '../../services/bookings';
import { isPaid, type PaymentRow } from '../../services/payments';
import type { ReviewRow } from '../../services/reviews';
import ErrorAlert from '../ErrorAlert';
import ConfirmDialog from '../ui/ConfirmDialog';
import FocusedStatus from '../ui/FocusedStatus';
import FoldRow from '../ui/FoldRow';
import LinkButton from '../ui/LinkButton';
import Loading from '../ui/Loading';
import { cardClassRoomy, cardSurface, simpleButton, simpleInput, simpleLabel } from '../ui/classes';
import { simpleScope } from '../ui/simpleScope';
import BookingAddressSheet from './BookingAddressSheet';
import BookingProgress from './BookingProgress';
import BookingStatusBadge from './BookingStatusBadge';
import { ContactLinks } from './ContactBlock';
import FinishAndReview, { SentReview } from './FinishAndReview';
import HumanHelpLink from './HumanHelpLink';
import PixPayNow from './PixPayNow';
import { CLIENT_CANCELABLE, REASON_MAX, bookingNumber, canReview } from './clientBookingModel';
import { formatPeriod } from './format';
import { isAgreed, useAgreement } from './useAgreement';

interface Props {
  data: {
    booking: BookingView;
    events: BookingEventRow[];
    payments: PaymentRow[];
    /** platform_settings.escrow_enabled */
    escrowEnabled: boolean;
    review: ReviewRow | null;
    /** The client asked to change the time of this booking. */
    projectNotice: unknown;
    /** From the occupation's rules: false = ratings are not shown publicly; undefined = unknown. */
    publicRatings: boolean | undefined;
    /** Reference time taken when the data was read (keeps render pure). */
    loadedAt: number;
    today: string;
  };
  userId: string;
  /** A failed reread; what was read before stays on the screen. */
  error: unknown;
  reload: () => void;
}

/** What only the provider can change: the screen looks by itself while it waits. */
const WAITING: readonly BookingView['status'][] = ['requested', 'paid', 'in_progress'];

const title = 'text-lg font-bold text-gray-800';

/**
 * /atendimentos/:id for the client on the simple screens (plan SC-10, DD237): what was agreed, one thing to do at a
 * time (the address, then the Pix, then "foi feito?" and the stars), who to talk to, and the rest closed at the end.
 */
const ClientBooking: React.FC<Props> = ({ data, userId, error, reload }) => {
  const { booking, events, payments, review, projectNotice, escrowEnabled, publicRatings, loadedAt, today } = data;
  const { status } = booking;
  const occupation = findOccupation(booking.occupation_slug)?.name ?? booking.occupation_slug;
  const when = formatPeriod(booking.when);
  const number = bookingNumber(booking.id);
  const agreed = isAgreed(booking);
  const agreement = useAgreement(booking);
  const rides = useRideNetwork();
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  const [later, setLater] = useState(false);
  const [editing, setEditing] = useState(false);
  // The form of the address was closed by "Voltar": the focus goes back to what opened it
  const [left, setLeft] = useState(false);
  const [retried, setRetried] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  usePolling(reload, { enabled: WAITING.includes(status), intervalMs: 20_000, slowAfterMs: 600_000, slowIntervalMs: 60_000 });

  // The tapped button leaves with the old state: the focus goes to the answer
  const say = (text: string) => {
    setNotice(current => ({ id: (current?.id ?? 0) + 1, text }));
    reload();
  };

  const cancel = async () => {
    setBusy(true);
    setFailure(null);
    try {
      const { notice: openPix } = await transitionBooking(booking.id, 'canceled', reason, status);
      setCanceling(false);
      say(openPix ? `${t.cancelado2} ${t.cancelarPixAberto}` : t.cancelado2);
    } catch (err) {
      setCanceling(false);
      setFailure(err);
    } finally {
      setBusy(false);
    }
  };

  const address = agreement.data?.address;
  const paid = payments.some(p => isPaid(p) || p.status === 'held');
  const open = payments.find(p => p.status === 'pending') ?? null;
  // The database refuses a new address once the job starts
  const missing = agreed && status !== 'in_progress' && address === null;
  const asking = editing || (missing && !later);
  // Once the job starts the server makes no new charge, but the one already open can still be paid until its day
  const stillOpen = booking.origin === 'platform' && ['in_progress', 'completed', 'released'].includes(status) && open !== null && !(open.due_date && open.due_date < today);
  // One thing at a time: the address, then the payment. A Pix that is already open stays in sight
  const paying = !paid && booking.price_cents > 0
    && (stillOpen || (agreed && status === 'accepted' && !!agreement.data && (!missing || later || open !== null)));

  let state: React.ReactNode = null;
  if (status === 'requested') state = <p>{t.esperando}</p>;
  else if (status === 'canceled') {
    state = (
      <>
        <p>{open ? `${t.cancelado} ${t.cancelarPixAberto}` : t.cancelado}</p>
        <Link to={requestPath(booking.occupation_slug)} className={simpleButton}>{t.pedirDeNovo}</Link>
      </>
    );
  }
  else if (booking.origin !== 'platform' && status !== 'completed' && status !== 'released') state = <p>{t.semPagarAqui}</p>;
  else if (status === 'in_progress') state = <p>{t.andamento}</p>;
  else if (status === 'paid' || (status === 'accepted' && paid)) state = <p role="status">{t.pago}</p>;
  else if (status === 'disputed') {
    state = (
      <>
        <p>{t.comProblema}</p>
        <HumanHelpLink occupationName={occupation} number={number} />
      </>
    );
  } else if (status === 'completed' || status === 'released') {
    state = (
      <FinishAndReview
        booking={booking}
        payments={payments}
        events={events}
        review={review}
        publicRatings={publicRatings}
        occupationName={occupation}
        userId={userId}
        now={loadedAt}
        onChanged={say}
      />
    );
  }

  const row = (label: string, content: React.ReactNode) => (
    <>
      <dt className="text-gray-600">{label}</dt>
      <dd className="min-w-0 font-medium text-gray-800 break-words">{content}</dd>
    </>
  );

  return (
    <div className={`${simpleScope} mx-auto max-w-xl space-y-5 px-4 py-6 text-base text-gray-700`}>
      <Link to="/meus-servicos" className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary">
        <ChevronLeft size={20} aria-hidden="true" /> {t.voltarLista}
      </Link>

      <header className={`${cardClassRoomy} space-y-3`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="min-w-0 text-2xl font-bold text-gray-800 break-words">{occupation}</h1>
          <BookingStatusBadge status={status} simple />
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2">
          {booking.counterpart_name && row(combinado.quem, booking.counterpart_slug
            ? <Link to={`/p/${booking.counterpart_slug}`} aria-label={`${booking.counterpart_name}. ${t.verPagina}`} className="-my-2.5 inline-block min-w-11 py-2.5 text-primary underline">{booking.counterpart_name}</Link>
            : booking.counterpart_name)}
          {row(combinado.quandoRotulo, when)}
          {agreed && agreement.data && row(combinado.onde, (
            <>
              {address ? (
                <>
                  {address.street}, {address.number}
                  {address.complement && <span className="block">{combinado.enderecoComplemento(address.complement)}</span>}
                  {address.reference && <span className="block">{combinado.enderecoReferencia(address.reference)}</span>}
                </>
              ) : address === null ? combinado.semEndereco : combinado.enderecoFalhou}
              {address === undefined && <LinkButton className="block" onClick={agreement.reload}>{combinado.tentar}</LinkButton>}
              {!asking && (address?.editable || missing) && (
                <LinkButton className="block" ref={left ? focusOnMount : undefined} onClick={() => setEditing(true)}>{address ? combinado.mudar : t.informarEndereco}</LinkButton>
              )}
            </>
          ))}
          {booking.price_cents > 0 && row(combinado.quanto, formatCents(booking.price_cents))}
          {booking.notes && row(t.recado, <span className="whitespace-pre-line">{booking.notes}</span>)}
          {booking.canceled_reason && row(t.motivo, <span className="whitespace-pre-line">{booking.canceled_reason}</span>)}
        </dl>
      </header>

      {notice && <FocusedStatus key={notice.id}>{notice.text}</FocusedStatus>}
      <ErrorAlert error={error} withAction onRetry={reload} />
      {Boolean(projectNotice) && (
        <section aria-labelledby="servico-mudanca" className="space-y-1 rounded-2xl border border-amber-100 bg-amber-50 p-5 text-amber-900">
          <h2 id="servico-mudanca" className="font-bold">{t.revisarTitulo}</h2>
          <p>{t.revisarTexto}</p>
        </section>
      )}

      {agreed && !agreement.data && <Loading />}
      {asking && (
        <div ref={editing ? focusOnMount : undefined} tabIndex={-1} className={`${cardClassRoomy} focus:outline-hidden`}>
          <BookingAddressSheet
            bookingId={booking.id}
            initial={address ?? null}
            onSaved={() => {
              setEditing(false);
              setNotice(current => ({ id: (current?.id ?? 0) + 1, text: combinado.salvo }));
              agreement.reload();
            }}
            // With nothing left to pay the address is the only thing missing, and it stays asked
            onSkip={editing ? () => { setEditing(false); setLeft(true); } : status === 'accepted' ? () => setLater(true) : undefined}
          />
        </div>
      )}
      {state && <div className={`${cardClassRoomy} space-y-3`}>{state}</div>}
      {paying && (
        <section aria-labelledby="servico-pagar" className={`${cardClassRoomy} space-y-3`}>
          <h2 id="servico-pagar" ref={later ? focusOnMount : undefined} tabIndex={-1} className={`${title} focus:outline-hidden`}>{pagamento.titulo(formatCents(booking.price_cents))}</h2>
          <PixPayNow booking={booking} pending={open} today={today} onPaid={reload} onlyOpen={stillOpen} kept={escrowEnabled} />
        </section>
      )}
      {!paying && payments.length > 0 && <AsaasFinancialNotice />}
      {review && status !== 'released' && (
        <section aria-labelledby="sua-nota" className={`${cardClassRoomy} space-y-2`}>
          <h2 id="sua-nota" className={title}>{t.suaNota}</h2>
          <SentReview review={review} />
        </section>
      )}

      {agreed && agreement.data && (
        <section aria-labelledby="servico-contato" className={`${cardClassRoomy} space-y-3`}>
          <h2 key={String(agreement.data.phone === undefined)} id="servico-contato" ref={retried ? focusOnMount : undefined} tabIndex={-1} className={`${title} focus:outline-hidden`}>{combinado.contatoTitulo}</h2>
          {agreement.data.phone ? (
            <ContactLinks phone={agreement.data.phone} occupationName={occupation} when={when} />
          ) : agreement.data.phone === null ? (
            <p>{combinado.semTelefone}</p>
          ) : (
            <p>
              {combinado.telefoneFalhou} <LinkButton onClick={() => { setRetried(true); agreement.reload(); }}>{combinado.tentar}</LinkButton>
            </p>
          )}
        </section>
      )}

      <ErrorAlert error={failure} withAction />
      <div className={`${cardSurface} divide-y divide-gray-100`}>
        <FoldRow title={t.etapasTitulo} icon={<ListChecks size={20} aria-hidden="true" className="text-gray-500" />}>
          <div className="px-4 pb-4">
            <BookingProgress status={status} payments={payments} reviewed={review !== null} reviewable={canReview(booking, payments, events)} events={events} />
          </div>
        </FoldRow>
        {/* When the job is done the button is in the question above; with a problem open, the person is */}
        {status !== 'completed' && status !== 'disputed' && (
          <FoldRow title={t.problema} icon={<LifeBuoy size={20} aria-hidden="true" className="text-gray-500" />}>
            <div className="space-y-3 px-4 pb-4">
              <p>{t.problemaAntes}</p>
              <HumanHelpLink occupationName={occupation} number={number} />
            </div>
          </FoldRow>
        )}
        {/* The page behind this link can only say no while the rides are closed */}
        {rides.open && agreed && booking.origin === 'platform' && (
          <Link to={`/atendimentos/${booking.id}/mobilidade`} className="flex min-h-12 items-center gap-3 px-4 py-3 font-semibold text-gray-800">
            <Car size={20} aria-hidden="true" className="text-gray-500" /> {t.transporte}
          </Link>
        )}
        {CLIENT_CANCELABLE.includes(status) && (
          <button
            type="button"
            onClick={() => setCanceling(true)}
            className="flex w-full items-center gap-3 px-4 py-3 text-left font-semibold text-red-700"
          >
            <CalendarX size={20} aria-hidden="true" /> {t.cancelar}
          </button>
        )}
      </div>

      <ConfirmDialog
        open={canceling}
        title={t.cancelarTitulo}
        confirmLabel={t.cancelarSim}
        cancelLabel={t.cancelarNao}
        danger
        busy={busy}
        onConfirm={() => void cancel()}
        onCancel={() => setCanceling(false)}
      >
        <p>{t.cancelarConsequencia[status]}</p>
        <label htmlFor="cancelar-motivo" className={`${simpleLabel} mt-3`}>{t.cancelarMotivo}</label>
        <textarea id="cancelar-motivo" rows={2} maxLength={REASON_MAX} className={simpleInput} value={reason} onChange={e => setReason(e.target.value)} />
      </ConfirmDialog>
    </div>
  );
};

export default ClientBooking;
