import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import BeforeApproval from '../../components/pro/BeforeApproval';
import CallCard from '../../components/pro/CallCard';
import { accountState } from '../../components/pro/earnings';
import FocusedStatus from '../../components/ui/FocusedStatus';
import MoreOptions from '../../components/pro/MoreOptions';
import OfferCard from '../../components/pro/OfferCard';
import { useProvider } from '../../components/pro/proContext';
import RequestCard from '../../components/pro/RequestCard';
import { loadRequests } from '../../components/pro/requestsData';
import SentPrices from '../../components/pro/SentPrices';
import Button from '../../components/ui/Button';
import { cardClassRoomy, linkClass, simpleButton } from '../../components/ui/classes';
import EmptyState from '../../components/ui/EmptyState';
import { simpleScope } from '../../components/ui/simpleScope';
import { features, loadPublicSettings } from '../../config/features';
import { aoVivo } from '../../copy/comum/ao-vivo';
import { chamado } from '../../copy/trabalho/chamado';
import { pedidos as t } from '../../copy/trabalho/pedidos';
import { trackStep } from '../../lib/journey';
import { useAsync } from '../../lib/useAsync';
import { useLiveReload } from '../../lib/useLiveReload';
import { newOrderCue } from '../../platform/newOrderCue';
import { sharePayload } from '../../platform/share';
import { listMyOffers } from '../../services/callNow';
import { listMyBookings } from '../../services/proAgenda';
import { getMyPaymentAccount } from '../../services/proBilling';
import { withdrawProposal, type OpenRequest } from '../../services/proMarketplace';
import { updateMyProvider } from '../../services/providers';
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

const watchNetwork = (changed: () => void) => {
  window.addEventListener('online', changed);
  window.addEventListener('offline', changed);
  return () => {
    window.removeEventListener('online', changed);
    window.removeEventListener('offline', changed);
  };
};
const isOnline = () => navigator.onLine !== false;

/** Requests turned off: one tap turns them on again, here, without a trip to the registration. */
const RequestsOff: React.FC<{ providerId: string; onTurnedOn: () => void }> = ({ providerId, onTurnedOn }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const turnOn = async () => {
    setBusy(true);
    setError(null);
    try {
      await updateMyProvider(providerId, { accepts_platform_requests: true });
      onTurnedOn();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };
  return (
    <section className={`${cardClassRoomy} space-y-4`}>
      <h2 className="text-lg font-bold text-gray-800">{t.desligado}</h2>
      <ErrorAlert error={error} />
      <Button variant="simple" disabled={busy} onClick={() => void turnOn()}>{busy ? t.ligando : t.ligar}</Button>
    </section>
  );
};

const NoRequests: React.FC<{ provider: ProviderRow }> = ({ provider }) => {
  const [message, setMessage] = useState('');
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

const frame = `mx-auto max-w-xl space-y-6 ${simpleScope}`;

/** `account`: the job was accepted and the person has not said where to receive yet. */
interface Notice {
  id: number;
  text: string;
  accepted: boolean;
  account: boolean;
}

const Live: React.FC<{ provider: ProviderRow }> = ({ provider }) => {
  const { refresh } = useProvider();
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
    return { ...next, waiting: new Set(ids), fresh: new Set(arrived.current) };
  }, provider.id);
  // Read once, apart from the list: it only decides the sentence after "Aceitar", and a failure keeps the ordinary one
  const { data: account } = useAsync(async () => accountState(await getMyPaymentAccount(provider.id), Date.now()), provider.id);
  const [writing, setWriting] = useState<string | null>(null);
  // The requests answered in this visit stay where they were, also when they leave the list, until the person leaves
  const [sent, setSent] = useState<ReadonlyMap<string, { request: OpenRequest; priceCents: number }>>(new Map());
  const [notice, setNotice] = useState<Notice | null>(null);
  const [turnedOn, setTurnedOn] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const online = useSyncExternalStore(watchNetwork, isOnline);
  // While a price is being written the list stays still, so the form never leaves the screen
  useLiveReload(['requests', 'proposals', 'bookings'], reload, {
    userId: provider.id,
    enabled: Boolean(data) && writing === null,
    // A call lasts 5 minutes: one already taken leaves the screen within seconds
    ...(data?.calls.length ? { intervalMs: 5_000 } : {}),
  });

  const waiting = (data?.waiting.size ?? 0) > 0;
  useEffect(() => {
    trackStep('resposta', 'jornada', 'start', { hasAccount: true, uiVersion: 'nova' });
  }, []);
  useEffect(() => {
    if (!waiting) return;
    trackStep('resposta', 'pedido_visto', 'start', { hasAccount: true, uiVersion: 'nova' });
    trackStep('resposta', 'pedido_visto', 'done', { hasAccount: true, uiVersion: 'nova' });
  }, [waiting]);

  if (!data) return error ? <div className={frame}><ErrorAlert error={error} withAction onRetry={reload} /></div> : <PageStatus />;

  const { calls, offers, requests, proposals } = data;
  const off = !provider.accepts_platform_requests && !turnedOn;
  // An arrival already answered is not news anymore
  const isNews = (id: string) => data.fresh.has(id) && data.waiting.has(id) && !sent.has(id);
  const news = [...data.fresh].filter(isNews).length;
  const listed = [...requests, ...[...sent.values()].map(item => item.request).filter(item => !requests.some(open => open.id === item.id))];
  const rank = (item: OpenRequest) => (item.id === linkedId ? 0 : data.fresh.has(item.id) ? 1 : item.my_proposal_id && !sent.has(item.id) ? 3 : 2);
  // Inside each group, the order of the database
  const ordered = listed.sort((a, b) => rank(a) - rank(b) || Number(b.urgent) - Number(a.urgent) || Date.parse(b.created_at) - Date.parse(a.created_at));
  const say = (text: string, accepted = false, needsAccount = false) => {
    setNotice(before => ({ id: (before?.id ?? 0) + 1, text, accepted, account: needsAccount }));
    reload();
  };
  const answered = (text: string, accepted: boolean, needsAccount?: boolean) => {
    if (accepted) trackStep('resposta', 'jornada', 'done', { hasAccount: true, uiVersion: 'nova' });
    say(text, accepted, needsAccount);
  };
  const priceSent = (request: OpenRequest, priceCents: number) => {
    setSent(before => new Map(before).set(request.id, { request, priceCents }));
    setWriting(null);
    reload();
  };
  const blocked = (request: OpenRequest) => {
    setSent(before => new Map([...before].filter(([id]) => id !== request.id)));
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
  const chosen = proposals.filter(item => item.status === 'accepted').length;

  return (
    <div className={frame}>
      <p role="status" className={online ? 'sr-only' : 'rounded-xl bg-amber-50 p-4 text-base text-amber-900'}>{online ? '' : aoVivo.semInternet}</p>
      {online && <ErrorAlert error={error} withAction onRetry={reload} />}
      <ErrorAlert error={failure} />
      <p role="status" className={news > 0 ? 'rounded-xl bg-primary/10 p-4 text-base font-semibold text-primary' : 'sr-only'}>
        {news > 0 ? t.chegou(news) : ''}
      </p>
      {notice && (
        <FocusedStatus key={notice.id}>
          <p>{notice.text}</p>
          {notice.account && <Link to="/pro/ganhos#recebimento" className={simpleButton}>{t.cadastrar}</Link>}
          {notice.accepted && <Link to="/pro/agenda" className={`${linkClass} inline-flex min-h-11 items-center`}>{t.verAgenda}</Link>}
        </FocusedStatus>
      )}
      {off && (
        <RequestsOff
          providerId={provider.id}
          onTurnedOn={() => {
            setTurnedOn(true);
            refresh();
            say(t.ligado);
          }}
        />
      )}
      {linkedId && ![...listed, ...calls.map(call => ({ id: call.request_id }))].some(item => item.id === linkedId) && <p className="rounded-xl bg-amber-50 p-4 text-base text-amber-900">{t.fechado}</p>}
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
                fresh={isNews(booking.id)}
                needsAccount={account === 'none' || account === 'stuck'}
                onAnswered={answered}
              />
            ))}
          </ul>
        </section>
      )}
      {ordered.length > 0 && (
        <section aria-labelledby="ped-abertos" className="space-y-3">
          <h2 id="ped-abertos" className="text-lg font-bold text-gray-800">{t.abertos}</h2>
          <ul className="space-y-3">
            {ordered.map(request => (
              <RequestCard
                key={request.id}
                providerId={provider.id}
                request={request}
                data={data}
                sentCents={sent.get(request.id)?.priceCents}
                fresh={isNews(request.id)}
                linked={request.id === linkedId}
                writing={writing === request.id}
                onWrite={on => setWriting(on ? request.id : null)}
                onSent={priceCents => priceSent(request, priceCents)}
                onBlocked={() => blocked(request)}
              />
            ))}
          </ul>
        </section>
      )}
      {/* Right after accepting, "Nenhum pedido agora" would only compete with what to do next */}
      {ordered.length + offers.length + calls.length === 0 && !off && !notice?.accepted && <NoRequests provider={provider} />}
      {proposals.length > 0 && (
        <MoreOptions label={t.enviadas(proposals.length)} hint={chosen > 0 ? t.escolhidos(chosen) : undefined}>
          <SentPrices data={data} onWithdraw={withdraw} />
        </MoreOptions>
      )}
    </div>
  );
};

const PedidosAoVivo: React.FC = () => {
  const { provider } = useProvider();
  // The database answers empty for whoever is not approved: nothing is asked
  return provider.status === 'approved' ? <Live provider={provider} /> : <BeforeApproval status={provider.status} screen="pedidos" />;
};

export default PedidosAoVivo;
