import React from 'react';
import { Link } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import BookingList from '../../components/pro/BookingList';
import NextStepCard from '../../components/pro/NextStepCard';
import { nextStep, startStep } from '../../components/pro/nextStep';
import { usePro } from '../../components/pro/proContext';
import ReviewForecast from '../../components/pro/ReviewForecast';
import { cardClassRoomy } from '../../components/ui/classes';
import { inicio as t } from '../../copy/trabalho/inicio';
import { AppError } from '../../lib/errors';
import { todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { usePolling } from '../../lib/usePolling';
import { latestConsents, listConsents } from '../../services/account';
import { listAvailability, listMyBookings } from '../../services/proAgenda';
import { getMyPaymentAccount } from '../../services/proBilling';
import { dayRange, overlaps } from '../../services/proFormat';
import { listOpenRequests } from '../../services/proMarketplace';
import { listMyServices } from '../../services/proServices';
import { listMyNeighborhoodIds, listMyOccupations } from '../../services/providers';
import type { ProviderRow } from '../../services/types';
import { getVerificationPlan } from '../../services/verificationPlan';

// Plan QT-07 (ui_journeys.trabalho): the home of who works answers one question, "what do I do now?".

/** One failed read stops the card: guessing the step would send the person to redo something already done. */
const load = async (provider: ProviderRow, userId: string) => {
  const approved = provider.status === 'approved';
  const [plan, consents, occupations, neighborhoods, availability, services, bookings, account, requests] = await Promise.all([
    getVerificationPlan(provider.id),
    listConsents(userId),
    listMyOccupations(provider.id),
    listMyNeighborhoodIds(provider.id),
    listAvailability(provider.id),
    listMyServices(provider.id),
    listMyBookings(provider.id),
    approved ? getMyPaymentAccount(provider.id) : Promise.resolve(null),
    // Only an approved provider receives requests
    approved ? listOpenRequests() : Promise.resolve([]),
  ]);
  if (!plan) throw new AppError('server_error');
  const openRequests = requests.filter(item => item.my_proposal_id === null).length;
  const today = dayRange(todayInSaoPaulo());
  return {
    today: bookings.filter(item => item.status !== 'canceled' && overlaps(item.period, today)),
    openRequests,
    step: nextStep({
      provider,
      plan,
      consentWithdrawn: latestConsents(consents).background_check?.granted === false,
      occupations,
      neighborhoodCount: neighborhoods.length,
      availabilityCount: availability.length,
      services,
      bookings,
      // Any other state already has the wallet that receives the payment of the client (payments-create)
      canReceive: account !== null && account.status !== 'creating',
      openRequests,
    }),
  };
};

const title = 'text-lg font-bold text-gray-800';
const link = 'inline-flex min-h-11 items-center text-base font-semibold text-primary underline';

const WithProvider: React.FC<{ provider: ProviderRow; userId: string }> = ({ provider, userId }) => {
  const { data, error, reload } = useAsync(() => load(provider, userId), `${provider.id}:${provider.status}`);
  const approved = provider.status === 'approved';
  // Plan QT-09: a new request shows up here too, without a touch
  usePolling(reload, { enabled: approved, intervalMs: 30_000, slowIntervalMs: 60_000 });
  if (!data) return error ? <ErrorAlert error={error} withAction onRetry={reload} /> : <PageStatus />;
  return (
    <>
      <NextStepCard step={data.step}>
        <ReviewForecast providerId={provider.id} status={provider.status} className="text-base font-semibold text-gray-800" />
      </NextStepCard>
      {(approved || data.today.length > 0) && (
        <section aria-labelledby="pro-hoje" className={`${cardClassRoomy} space-y-2`}>
          <h2 id="pro-hoje" className={title}>{t.hoje}</h2>
          <BookingList items={data.today} empty={t.nadaHoje} className="text-base" />
          <Link to="/pro/agenda" className={link}>{t.verAgenda}</Link>
        </section>
      )}
      {/* When everything is ready, the card itself already tells about the requests */}
      {approved && data.step.id !== 'pronto' && (
        <section aria-labelledby="pro-pedidos" className={`${cardClassRoomy} space-y-2`}>
          <h2 id="pro-pedidos" className={title}>{t.pedidos}</h2>
          <p className="text-base text-gray-700">{data.openRequests === 0 ? t.semPedidos : t.esperam(data.openRequests)}</p>
          <Link to="/pro/pedidos" className={link}>{t.verPedidos}</Link>
        </section>
      )}
      {approved && <Link to={`/p/${provider.slug}`} className={link}>{t.verPagina}</Link>}
    </>
  );
};

/** Goes inside ProPage with needsProvider={false}: without a registration the step is to create one. */
const Inicio: React.FC = () => {
  const { provider, userId } = usePro();
  return <div className="mx-auto max-w-xl space-y-5">{provider ? <WithProvider provider={provider} userId={userId} /> : <NextStepCard step={startStep} />}</div>;
};

export default Inicio;
