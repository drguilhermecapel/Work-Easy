import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { findOccupation } from '../../catalog';
import BlockButton from '../../components/BlockButton';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import { PROPOSAL_STATUS_LABELS, PROVIDER_STATUS_HELP } from '../../components/pro/labels';
import CallCard from '../../components/pro/CallCard';
import OfferCard from '../../components/pro/OfferCard';
import { useProvider } from '../../components/pro/proContext';
import { loadRequests, type RequestsData } from '../../components/pro/requestsData';
import SimpleProposalForm from '../../components/pro/SimpleProposalForm';
import SentProposals from '../../components/pro/SentProposals';
import ReportButton from '../../components/ReportButton';
import Button from '../../components/ui/Button';
import LinkButton from '../../components/ui/LinkButton';
import { cardClassRoomy, linkClass } from '../../components/ui/classes';
import EmptyState from '../../components/ui/EmptyState';
import LiveStatus from '../../components/ui/LiveStatus';
import { features, loadPublicSettings } from '../../config/features';
import { chamado } from '../../copy/trabalho/chamado';
import { pedidos as t } from '../../copy/trabalho/pedidos';
import { simples } from '../../copy/trabalho/simples';
import { trackStep } from '../../lib/journey';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { useLiveReload } from '../../lib/useLiveReload';
import { newOrderCue } from '../../platform/newOrderCue';
import { sharePayload } from '../../platform/share';
import { listMyOffers } from '../../services/callNow';
import { listMyBookings } from '../../services/proAgenda';
import { withdrawProposal, type OpenRequest } from '../../services/proMarketplace';
import { blockRequestAuthor } from '../../services/safety';
import type { ProposalRow, ProviderRow } from '../../services/types';

// Plan QT-09: what came in, live. Bookings that only need a "yes" come first; the open requests come below.

const load = async (providerId: string) => {
  const [data, requested, calls] = await Promise.all([
    loadRequests(providerId),
    listMyBookings(providerId, 'requested'),
    // Plan SC-12: without the switch nothing is asked, and a failure here never hides the ordinary requests
    loadPublicSettings().then(settings => (settings.callNowEnabled ? listMyOffers().catch(() => []) : [])),
  ]);
  const now = Date.now();
  const called = new Set(calls.map(call => call.request_id));
  return { ...data, calls, requests: data.requests.filter(item => !called.has(item.id)), offers: requested.filter(item => item.period.end.getTime() > now) };
};

const Request: React.FC<{
  provider: ProviderRow;
  request: OpenRequest;
  data: RequestsData;
  fresh: boolean;
  linked: boolean;
  writing: boolean;
  onWrite: (writing: boolean) => void;
  onChanged: () => void;
}> = ({ provider, request, data, fresh, linked, writing, onWrite, onChanged }) => {
  const [options, setOptions] = useState(false);
  const card = useRef<HTMLLIElement>(null);
  // The notice opened this request: bring it to the person, once
  useEffect(() => {
    if (!linked) return;
    card.current?.scrollIntoView?.({ block: 'center' });
    card.current?.focus({ preventScroll: true });
  }, [linked]);
  const full = request.proposal_count >= data.limit;
  const mine = data.proposals.find(item => item.id === request.my_proposal_id);
  return (
    <li ref={card} tabIndex={-1} className={`${cardClassRoomy} space-y-3 ${fresh || linked ? 'ring-2 ring-primary' : ''}`}>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-lg font-bold text-gray-900">{findOccupation(request.occupation_slug)?.name ?? request.occupation_slug}</h3>
          {fresh && <span className="rounded-full bg-primary/10 px-3 text-base font-semibold text-primary">{t.novo}</span>}
          {request.urgent && <span className="rounded-full bg-amber-100 px-3 text-base font-semibold text-amber-800">{t.urgente}</span>}
        </div>
        <p className="text-base font-semibold text-gray-800">{request.neighborhood_name}</p>
        {request.preferred_dates && <p className="text-base text-gray-700">{t.quando(request.preferred_dates)}</p>}
      </div>
      <p className="text-base text-gray-800 whitespace-pre-line break-words">{request.description}</p>
      {request.my_proposal_id ? (
        <p className="text-base text-gray-700">
          {t.jaMandou(mine ? formatCents(mine.price_cents) : null, request.my_proposal_status ? PROPOSAL_STATUS_LABELS[request.my_proposal_status].toLowerCase() : '')}
        </p>
      ) : writing ? (
        <SimpleProposalForm
          providerId={provider.id}
          request={request}
          today={data.today}
          recurring={data.recurringOccupations.has(request.occupation_slug)}
          onCancel={() => onWrite(false)}
          onSent={() => {
            onWrite(false);
            onChanged();
          }}
        />
      ) : (
        <>
          <p id={`ped-vagas-${request.id}`} className="text-base text-gray-600">
            {full ? simples.proposta.cheio(data.limit) : t.propostas(request.proposal_count, data.limit)}
          </p>
          <Button variant="simple" disabled={full} aria-describedby={`ped-vagas-${request.id}`} onClick={() => onWrite(true)}>{t.mandarPreco}</Button>
        </>
      )}
      <LinkButton onClick={() => setOptions(!options)} aria-expanded={options}>{t.opcoes}</LinkButton>
      {options && (
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          <ReportButton target={{ type: 'request', requestId: request.id }} label={t.denunciar} />
          <BlockButton
            onBlock={() => blockRequestAuthor(request.id)}
            label={t.bloquear}
            consequence={t.bloquearEfeito}
            onBlocked={onChanged}
          />
        </div>
      )}
    </li>
  );
};

const NoRequests: React.FC<{ provider: ProviderRow }> = ({ provider }) => {
  const [message, setMessage] = useState('');
  if (!provider.accepts_platform_requests) {
    return <EmptyState title={t.desligadoTitulo} text={t.desligadoTexto} action={{ label: t.desligadoBotao, to: '/pro/cadastro?ver=tudo' }} />;
  }
  const url = `${features.siteUrl ?? window.location.origin}/p/${provider.slug}`;
  const share = async () => {
    const outcome = await sharePayload({ text: t.compartilharTexto, url });
    setMessage(outcome === 'copied' ? t.copiado : outcome === 'unavailable' ? t.semCopia(url) : '');
  };
  return (
    <>
      <EmptyState title={t.vazioTitulo} text={t.vazioTexto} action={{ label: t.compartilhar, onClick: () => void share() }} />
      <p role="status" className="text-base text-gray-700 break-words">{message}</p>
    </>
  );
};

const Live: React.FC<{ provider: ProviderRow }> = ({ provider }) => {
  const [params] = useSearchParams();
  const linkedId = params.get('pedido');
  // What this visit already showed; the ids that arrived later are the new ones
  const seen = useRef<Set<string> | null>(null);
  const arrived = useRef(new Set<string>());
  const { data, error, reload } = useAsync(async () => {
    const next = await load(provider.id);
    const ids = [...next.calls.map(item => item.id), ...next.offers.map(item => item.id), ...next.requests.filter(item => !item.my_proposal_id).map(item => item.id)];
    const known = seen.current;
    const news = known ? ids.filter(id => !known.has(id)) : [];
    seen.current = new Set([...(known ?? []), ...ids]);
    for (const id of news) arrived.current.add(id);
    if (news.length > 0) newOrderCue();
    return { ...next, loadedAt: Date.now(), waiting: ids.length > 0, fresh: new Set(arrived.current) };
  }, provider.id);
  const [writing, setWriting] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; accepted: boolean } | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  // While a price is being written the list stays still, so the form never leaves the screen
  useLiveReload(['requests', 'proposals', 'bookings'], reload, {
    userId: provider.id,
    enabled: writing === null,
    // A call lasts 5 minutes: one already taken leaves the screen within seconds
    ...(data?.calls.length ? { intervalMs: 5_000 } : {}),
  });

  const waiting = data?.waiting ?? false;
  useEffect(() => {
    trackStep('resposta', 'jornada', 'start', { hasAccount: true, uiVersion: 'nova' });
  }, []);
  useEffect(() => {
    if (!waiting) return;
    trackStep('resposta', 'pedido_visto', 'start', { hasAccount: true, uiVersion: 'nova' });
    trackStep('resposta', 'pedido_visto', 'done', { hasAccount: true, uiVersion: 'nova' });
  }, [waiting]);

  if (!data) return error ? <ErrorAlert error={error} withAction onRetry={reload} /> : <PageStatus />;

  const { calls, offers, requests, proposals, fresh } = data;
  const rank = (item: OpenRequest) => (item.id === linkedId ? 0 : fresh.has(item.id) ? 1 : item.my_proposal_id ? 3 : 2);
  const ordered = [...requests].sort((a, b) => rank(a) - rank(b));
  const answered = (text: string, accepted: boolean) => {
    if (accepted) trackStep('resposta', 'jornada', 'done', { hasAccount: true, uiVersion: 'nova' });
    setNotice({ text, accepted });
    reload();
  };
  const withdraw = async (proposal: ProposalRow) => {
    setFailure(null);
    try {
      await withdrawProposal(proposal.id);
      reload();
    } catch (err) {
      setFailure(err);
    }
  };

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <ErrorAlert error={error ?? failure} />
      <LiveStatus updatedAt={data.loadedAt} next={t.chegamAqui} />
      <p role="status" className={fresh.size > 0 ? 'rounded-xl bg-primary/10 p-4 text-base font-semibold text-primary' : 'sr-only'}>
        {fresh.size > 0 ? t.chegou(fresh.size) : ''}
      </p>
      {notice && (
        <div role="status" className="rounded-xl bg-green-50 p-4 text-base text-green-800">
          {notice.text}{' '}
          {notice.accepted && <Link to="/pro/agenda" className={linkClass}>{t.verAgenda}</Link>}
        </div>
      )}
      {linkedId && ![...requests, ...calls.map(call => ({ id: call.request_id }))].some(item => item.id === linkedId) && <p className="rounded-xl bg-amber-50 p-4 text-base text-amber-900">{t.fechado}</p>}
      {calls.length > 0 && (
        <section aria-labelledby="ped-chamado" className="space-y-3">
          <h2 id="ped-chamado" className="text-lg font-bold text-gray-800">{chamado.titulo}</h2>
          <p className="text-base text-gray-700">{chamado.ajuda}</p>
          <ul className="space-y-3">{calls.map(call => <CallCard key={call.id} offer={call} onAnswered={answered} />)}</ul>
        </section>
      )}
      {offers.length > 0 && (
        <section aria-labelledby="ped-aceitar" className="space-y-3">
          <h2 id="ped-aceitar" className="text-lg font-bold text-gray-800">{t.aceitar}</h2>
          <ul className="space-y-3">
            {offers.map(booking => (
              <OfferCard
                key={booking.id}
                booking={booking}
                fresh={fresh.has(booking.id)}
                onAnswered={answered}
              />
            ))}
          </ul>
        </section>
      )}
      {requests.length > 0 ? (
        <section aria-labelledby="ped-abertos" className="space-y-3">
          <h2 id="ped-abertos" className="text-lg font-bold text-gray-800">{t.abertos}</h2>
          <ul className="space-y-3">
            {ordered.map(request => (
              <Request
                key={request.id}
                provider={provider}
                request={request}
                data={data}
                fresh={fresh.has(request.id)}
                linked={request.id === linkedId}
                writing={writing === request.id}
                onWrite={on => setWriting(on ? request.id : null)}
                onChanged={reload}
              />
            ))}
          </ul>
        </section>
      ) : (
        offers.length + calls.length === 0 && <NoRequests provider={provider} />
      )}
      {proposals.length > 0 && (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-base font-semibold text-primary">{t.enviadas(proposals.length)}</summary>
          <SentProposals data={data} onWithdraw={withdraw} />
        </details>
      )}
    </div>
  );
};

const PedidosAoVivo: React.FC = () => {
  const { provider } = useProvider();
  if (provider.status === 'approved') return <Live provider={provider} />;
  // The database answers empty for whoever is not approved: nothing is asked
  return (
    <EmptyState title={t.semCadastro} text={PROVIDER_STATUS_HELP[provider.status]} action={{ label: t.proximoPasso, to: '/pro' }} />
  );
};

export default PedidosAoVivo;
