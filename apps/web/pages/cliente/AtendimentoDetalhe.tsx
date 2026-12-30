import React, { Suspense, lazy, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { findOccupation, loadPolicies } from '../../catalog';
import { loadPublicSettings } from '../../config/features';
import { useAuth } from '../../contexts/AuthContext';
import { backendEnabled } from '../../lib/supabase';
import { todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { setRoleMode } from '../../lib/roleMode';
import { getBooking, listBookingEvents } from '../../services/bookings';
import { listBookingPayments } from '../../services/payments';
import { getMyReceiving } from '../../services/proBilling';
import { getBookingReview } from '../../services/reviews';
import { getServiceProjectNotice } from '../../services/projectPlans';
import BackendNotice from '../../components/BackendNotice';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import RequireSession from '../../components/RequireSession';
import BookingStatusBadge from '../../components/cliente/BookingStatusBadge';
import BookingTimeline from '../../components/cliente/BookingTimeline';
import { formatPeriod } from '../../components/cliente/format';
import { cardClassRoomy } from '../../components/ui/classes';
import { simpleScope } from '../../components/ui/simpleScope';

// Each side has its own page (plan SC-10, DD237)
const ClientBooking = lazy(() => import('../../components/cliente/ClientBooking'));
const WorkBooking = lazy(() => import('../../components/pro/WorkBooking'));

const BookingDetail: React.FC<{ id: string; userId: string }> = ({ id, userId }) => {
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
  // An e-mail or a notice opens it from outside: the bar takes the side of whoever reads it
  const side = result.data?.booking.role;
  useEffect(() => {
    if (side) setRoleMode(side === 'provider' ? 'profissional' : 'cliente');
  }, [side]);

  if (result.loading && !result.data) return <PageStatus />;
  if (!result.data) {
    return (
      <div className={`max-w-3xl mx-auto px-4 py-8 space-y-4 ${simpleScope}`}>
        {/* The way out of a booking that is not there is the link below */}
        <ErrorAlert error={result.error} withAction={result.error?.code !== 'not_found'} onRetry={result.reload} />
        <Link to="/atendimentos" className="inline-flex min-h-11 items-center text-sm text-primary underline">Voltar para a lista</Link>
      </div>
    );
  }

  const { booking } = result.data;
  if (booking.role === 'client') {
    return (
      <Suspense fallback={<PageStatus />}>
        <ClientBooking data={result.data} userId={userId} error={result.error} reload={result.reload} />
      </Suspense>
    );
  }
  const { when } = booking;
  if (booking.role === 'provider' && when) {
    return (
      <Suspense fallback={<PageStatus />}>
        <WorkBooking data={{ ...result.data, booking: { ...booking, when } }} userId={userId} error={result.error} reload={result.reload} />
      </Suspense>
    );
  }
  // Neither side of it, as an administrator who opens the address: what happened, and nothing to tap
  return (
    <div className={`mx-auto max-w-xl px-4 py-8 space-y-5 ${simpleScope}`}>
      <header className={`${cardClassRoomy} space-y-2`}>
        <BookingStatusBadge status={booking.status} simple />
        <h1 className="text-2xl font-bold text-gray-800 break-words">{findOccupation(booking.occupation_slug)?.name ?? booking.occupation_slug}</h1>
        <p className="text-base text-gray-700">{formatPeriod(when)}</p>
      </header>
      <ErrorAlert error={result.error} withAction onRetry={result.reload} />
      <BookingTimeline events={result.data.events} booking={booking} userId={userId} />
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
