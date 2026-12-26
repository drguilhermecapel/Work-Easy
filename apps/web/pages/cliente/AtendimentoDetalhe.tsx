import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CalendarDays, CheckCircle2, ChevronLeft } from 'lucide-react';
import { findOccupation, loadPolicies } from '../../catalog';
import { loadPublicSettings } from '../../config/features';
import { useAuth } from '../../contexts/AuthContext';
import { backendEnabled } from '../../lib/supabase';
import { formatCents } from '../../lib/money';
import { todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { useRidesShown } from '../../lib/useRidesShown';
import { useJourney } from '../../lib/useJourney';
import { setRoleMode } from '../../lib/roleMode';
import { getBooking, listBookingEvents } from '../../services/bookings';
import { isPaid, listBookingPayments } from '../../services/payments';
import { getMyReceiving } from '../../services/proBilling';
import { getBookingReview } from '../../services/reviews';
import { getServiceProjectNotice } from '../../services/projectPlans';
import BackendNotice from '../../components/BackendNotice';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import RequireSession from '../../components/RequireSession';
import BookingActions from '../../components/cliente/BookingActions';
import BookingStatusBadge from '../../components/cliente/BookingStatusBadge';
import BookingTimeline from '../../components/cliente/BookingTimeline';
import PaymentPanel from '../../components/cliente/PaymentPanel';
import ReviewPanel from '../../components/cliente/ReviewPanel';
import { formatDateTime, formatPeriod } from '../../components/cliente/format';
import { cardClassRoomy } from '../../components/ui/classes';
import { simpleScope } from '../../components/ui/simpleScope';

// Plan SC-08: "O combinado", the address and the contact, loaded only when they apply
const BookingAgreement = lazy(() => import('../../components/cliente/BookingAgreement'));
// The whole page of the client, only on the simple screens (plan SC-10, DD237)
const ClientBooking = lazy(() => import('../../components/cliente/ClientBooking'));
// The whole page of who works, only on the simple screens
const WorkBooking = lazy(() => import('../../components/pro/WorkBooking'));

const RideLink: React.FC<{ id: string }> = ({ id }) => useRidesShown().shown && (
  <Link to={`/atendimentos/${id}/mobilidade`} className="block rounded-xl border border-gray-200 bg-white p-4 font-semibold text-primary">
    Transporte opcional do profissional
  </Link>
);

const BookingDetail: React.FC<{ id: string; userId: string }> = ({ id, userId }) => {
  const clientJourney = useJourney('cliente');
  const workJourney = useJourney('trabalho');
  const result = useAsync(async () => {
    const booking = await getBooking(id, userId);
    const [events, payments, review, settings, policies, projectNotice, account] = await Promise.all([
      listBookingEvents(id),
      listBookingPayments(id),
      getBookingReview(id),
      loadPublicSettings(),
      loadPolicies(),
      booking.role && booking.origin === 'platform' && ['accepted', 'paid', 'in_progress'].includes(booking.status)
        ? getServiceProjectNotice(id).catch(() => null) : null,
      booking.role === 'provider' && booking.provider_id ? getMyReceiving(booking.provider_id).catch(() => undefined) : undefined,
    ]);
    // Reference time taken when the data is read (keeps render pure)
    const loadedAt = Date.now();
    return {
      booking,
      events,
      payments,
      review,
      projectNotice,
      account,
      escrowEnabled: settings.escrowEnabled,
      publicRatings: policies[booking.occupation_slug]?.ratingRanking,
      loadedAt,
      today: todayInSaoPaulo(new Date(loadedAt)),
    };
  }, `${userId}:${id}`);
  const [notice, setNotice] = useState<string | null>(null);
  // An e-mail or a notice opens it from outside: the bar takes the side of whoever reads it
  const side = result.data?.booking.role;
  useEffect(() => {
    if (side) setRoleMode(side === 'provider' ? 'profissional' : 'cliente');
  }, [side]);

  if (result.loading && !result.data) return <PageStatus />;
  if (!result.data) {
    // Whose booking it is comes with the data: here either simple journey is enough for the bigger text and a way out
    const simple = clientJourney.isNew || workJourney.isNew;
    return (
      <div className={`max-w-3xl mx-auto px-4 py-8 space-y-4 ${simple ? simpleScope : ''}`.trim()}>
        {/* The way out of a booking that is not there is the link below */}
        <ErrorAlert error={result.error} withAction={simple && result.error?.code !== 'not_found'} onRetry={result.reload} />
        <Link to="/atendimentos" className={`${simple ? 'inline-flex min-h-11 items-center ' : ''}text-sm text-primary underline`}>{simple ? 'Voltar para a lista' : 'Voltar para Meus atendimentos'}</Link>
      </div>
    );
  }

  const { booking, events, payments, review, projectNotice, escrowEnabled, publicRatings, loadedAt, today } = result.data;
  const refresh = () => result.reload();
  if (booking.role === 'client' && clientJourney.isNew) {
    return (
      <Suspense fallback={<PageStatus />}>
        <ClientBooking data={result.data} userId={userId} error={result.error} reload={result.reload} />
      </Suspense>
    );
  }
  const { when } = booking;
  if (booking.role === 'provider' && workJourney.isNew && when) {
    return (
      <Suspense fallback={<PageStatus />}>
        <WorkBooking data={{ ...result.data, booking: { ...booking, when } }} userId={userId} error={result.error} reload={result.reload} />
      </Suspense>
    );
  }
  const occupationName = findOccupation(booking.occupation_slug)?.name ?? booking.occupation_slug;
  const counterpartLabel = booking.role === 'provider' ? 'Cliente' : 'Profissional';
  const done = (message: string) => {
    setNotice(message);
    refresh();
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-5">
      <Link to="/atendimentos" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-primary">
        <ChevronLeft size={16} aria-hidden="true" /> Meus atendimentos
      </Link>

      <header className={`${cardClassRoomy} space-y-2`}>
        <div className="flex flex-wrap items-center gap-2">
          <BookingStatusBadge status={booking.status} />
          {booking.origin === 'own' && <span className="text-xs font-bold px-2 py-0.5 rounded-sm bg-gray-100 text-gray-700">Cliente próprio do profissional</span>}
        </div>
        <h1 className="text-xl font-bold text-gray-800 break-words">{occupationName}</h1>
        {booking.counterpart_name && (
          <p className="text-sm text-gray-700 break-words">
            {counterpartLabel}: {booking.counterpart_name}
            {booking.counterpart_slug && booking.role === 'client' && (
              <>
                {' · '}
                <Link to={`/p/${booking.counterpart_slug}`} className="text-primary underline">Ver página</Link>
              </>
            )}
          </p>
        )}
        <p className="text-sm text-gray-700 flex items-center gap-1.5">
          <CalendarDays size={16} className="shrink-0 text-gray-500" aria-hidden="true" /> {formatPeriod(booking.when)}
        </p>
        <p className="text-xs text-gray-500">Horário de Brasília.</p>
        {booking.price_cents > 0 && <p className="text-lg font-bold text-gray-900">{formatCents(booking.price_cents)}</p>}
        {booking.notes && <p className="text-sm text-gray-600 whitespace-pre-line break-words">Observações: {booking.notes}</p>}
        {booking.canceled_reason && (
          <p className="text-sm text-gray-600 whitespace-pre-line break-words">Motivo do cancelamento: {booking.canceled_reason}</p>
        )}
      </header>

      {notice && (
        <div role="status" className="bg-green-50 border border-green-100 text-green-800 rounded-2xl p-4 text-sm flex items-center gap-2">
          <CheckCircle2 size={16} className="shrink-0" aria-hidden="true" /> {notice}
        </div>
      )}
      <ErrorAlert error={result.error} />
      {projectNotice && !result.error && !result.loading && (
        <section aria-labelledby="aviso-horario" className="space-y-1 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          <h2 id="aviso-horario" className="font-semibold">Horário a revisar</h2>
          <p>{booking.role === 'provider' ? 'O cliente pediu para combinar uma revisão do horário deste atendimento.' : 'Você pediu para combinar uma revisão do horário com o profissional.'}</p>
          <p>Registrado em {formatDateTime(projectNotice.created_at)}. O horário exibido acima continua valendo até uma alteração confirmada.</p>
        </section>
      )}

      {booking.role === 'provider' && (
        <Suspense fallback={null}>
          <BookingAgreement booking={booking} occupationName={occupationName} />
        </Suspense>
      )}
      <BookingActions key={booking.status} booking={booking} now={loadedAt} kept={payments.some(item => item.escrow && isPaid(item))} onDone={done} />
      {booking.role && booking.origin === 'platform' && ['accepted', 'paid', 'in_progress'].includes(booking.status) &&
        <RideLink id={id} />}
      <PaymentPanel
        booking={booking}
        payments={payments}
        escrowEnabled={escrowEnabled}
        today={today}
        onChanged={refresh}
      />
      <ReviewPanel
        booking={booking}
        payments={payments}
        events={events}
        review={review}
        publicRatings={publicRatings}
        userId={userId}
        onSent={() => done('Avaliação enviada. Obrigado!')}
      />
      <BookingTimeline events={events} booking={booking} userId={userId} />
    </div>
  );
};

const AtendimentoDetalhe: React.FC = () => {
  const auth = useAuth();
  const { id = '' } = useParams();
  if (!backendEnabled || auth.mode !== 'backend') {
    return (
      <BackendNotice title="Atendimentos online ainda não disponíveis">
        <p>Nesta versão de demonstração, os atendimentos não ficam guardados no app.</p>
      </BackendNotice>
    );
  }
  return (
    <RequireSession>
      <BookingDetail key={id} id={id} userId={auth.authUser?.id ?? ''} />
    </RequireSession>
  );
};

export default AtendimentoDetalhe;
