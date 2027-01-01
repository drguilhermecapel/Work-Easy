import React from 'react';
import SwitchProvider from '../../components/pro/SwitchProvider';
import { Link } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import JobSummary from '../../components/pro/JobSummary';
import { isDue, isOpen } from '../../components/pro/jobs';
import NextStepCard from '../../components/pro/NextStepCard';
import { nextStep, startStep } from '../../components/pro/nextStep';
import { usePro } from '../../components/pro/proContext';
import { canReceive, inAnalysis, paidDirectly } from '../../components/pro/receivingAccount';
import ReviewForecast from '../../components/pro/ReviewForecast';
import { cardClassRoomy } from '../../components/ui/classes';
import { loadPublicSettings } from '../../config/features';
import { inicio as t } from '../../copy/trabalho/inicio';
import { AppError } from '../../lib/errors';
import { todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { usePolling } from '../../lib/usePolling';
import { latestConsents, listConsents } from '../../services/account';
import { AGREED_STATUSES } from '../../services/bookings';
import { listAvailability, listMyBookings } from '../../services/proAgenda';
import { getMyReceiving } from '../../services/proBilling';
import { listOpenRequests } from '../../services/proMarketplace';
import { listMyServices } from '../../services/proServices';
import { listMyOccupations } from '../../services/providers';
import type { ProviderRow } from '../../services/types';
import { getVerificationPlan } from '../../services/verificationPlan';

// Plan QT-07: the home of who works answers one question, "what do I do now?".

/** One failed read stops the card: guessing the step would send the person to redo something already done. */
const load = async (provider: ProviderRow, userId: string) => {
  const approved = provider.status === 'approved';
  const [plan, consents, occupations, availability, services, bookings, account, requests, settings] = await Promise.all([
    getVerificationPlan(provider.id),
    listConsents(userId),
    listMyOccupations(provider.id),
    listAvailability(provider.id),
    listMyServices(provider.id),
    listMyBookings(provider.id),
    approved ? getMyReceiving(provider.id) : Promise.resolve(null),
    // Only an approved provider receives requests
    approved ? listOpenRequests() : Promise.resolve([]),
    loadPublicSettings(),
  ]);
  if (!plan) throw new AppError('server_error');
  // A request that already has the maximum of prices waits for nobody
  const openRequests = requests.filter(item => item.my_proposal_id === null && item.proposal_count < settings.proposalLimit).length;
  const today = todayInSaoPaulo();
  const agreed = bookings.filter(item => AGREED_STATUSES.includes(item.status) && isOpen(item, Date.now(), today));
  const due = agreed.filter(item => isDue(item.period, today));
  return {
    today,
    // The jobs of today, or the next one when today is free
    jobs: due.length > 0 ? due : agreed.slice(0, 1),
    openRequests,
    step: nextStep({
      provider,
      plan,
      consentWithdrawn: latestConsents(consents).background_check?.granted === false,
      occupations,
      hasPlace: provider.base_neighborhood_id !== null,
      availabilityCount: availability.length,
      services,
      bookings,
      canReceive: canReceive(account) || paidDirectly(account),
      inAnalysis: inAnalysis(account),
      acceptsRequests: provider.accepts_platform_requests,
      openRequests,
    }),
  };
};

const title = 'text-lg font-bold text-gray-800';
const link = 'inline-flex min-h-11 items-center text-base font-semibold text-primary underline';

const WithProvider: React.FC<{ provider: ProviderRow; userId: string; refresh: () => void }> = ({ provider, userId, refresh }) => {
  const { data, error, reload } = useAsync(() => load(provider, userId), `${provider.id}:${provider.status}`);
  const approved = provider.status === 'approved';
  // A new request shows up here too, without a touch (plan QT-09). Before the approval what changes is the registration
  // itself, and the card asks the person to come back for the answer: coming back to the tab reads it again
  usePolling(approved ? reload : refresh, { enabled: Boolean(data) && provider.status !== 'draft', intervalMs: 30_000, slowIntervalMs: 60_000 });
  if (!data) return error ? <ErrorAlert error={error} withAction onRetry={reload} /> : <PageStatus />;
  // When the card itself is about the requests, it already says how many there are
  const requests = data.openRequests > 0 && data.step.id !== 'pedidos';
  return (
    <>
      <NextStepCard step={data.step}>
        <ReviewForecast providerId={provider.id} status={provider.status} className="text-base font-semibold text-gray-800" />
      </NextStepCard>
      {data.jobs.length > 0 && (
        <section aria-labelledby="pro-atendimentos" className={`${cardClassRoomy} space-y-3`}>
          <h2 id="pro-atendimentos" className={title}>{t.atendimentos(data.jobs.length)}</h2>
          <ul className="space-y-4">
            {data.jobs.map(job => (
              <li key={job.id} className="border-b border-gray-100 pb-4"><JobSummary job={job} today={data.today} /></li>
            ))}
          </ul>
          <Link to="/pro/agenda" className={link}>{t.verAgenda}</Link>
        </section>
      )}
      {requests && (
        <section aria-labelledby="pro-pedidos" className={`${cardClassRoomy} space-y-2`}>
          <h2 id="pro-pedidos" className={title}>{t.pedidos}</h2>
          <p className="text-base text-gray-700">{t.esperam(data.openRequests)}.</p>
          <Link to="/pro/pedidos" className={link}>{t.verPedidos}</Link>
        </section>
      )}
      {approved && !requests && <Link to={`/p/${provider.slug}`} className={link}>{t.verPagina}</Link>}
    </>
  );
};

/** Goes inside ProPage. Without a registration the step is to create one, on this tab and on all the others. */
const Inicio: React.FC = () => {
  const { provider, ...rest } = usePro();
  return <div className="mx-auto max-w-xl space-y-5">{provider ? <WithProvider provider={provider} {...rest} /> : <><SwitchProvider /><NextStepCard step={startStep} /></>}</div>;
};

export default Inicio;
