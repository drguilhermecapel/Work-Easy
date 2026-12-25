import React, { Suspense, lazy, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { CalendarClock, CheckCircle2, ChevronLeft } from 'lucide-react';
import { findOccupation } from '../../catalog';
import { useAuth } from '../../contexts/AuthContext';
import { backendEnabled } from '../../lib/supabase';
import { AppError } from '../../lib/errors';
import { trackStep } from '../../lib/journey';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { useJourney } from '../../lib/useJourney';
import { useLiveReload } from '../../lib/useLiveReload';
import { pedidoVivo } from '../../copy/cliente/pedidoVivo';
import { combinado } from '../../copy/cliente/combinado';
import { listNeighborhoods } from '../../services/neighborhoods';
import { saoPauloDateTime, todayInSaoPaulo } from '../../lib/timezone';
import {
  acceptProposal,
  getRequest,
  getRequestLiveStatus,
  listProposals,
  listResponders,
  type ProposalWithProvider,
  type RequestLiveStatus as LiveStatus,
  type Responder,
} from '../../services/requests';
import BackendNotice from '../../components/BackendNotice';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import RequireSession from '../../components/RequireSession';
import Loading from '../../components/ui/Loading';
import { PROPOSAL_STATUS_LABELS, REQUEST_STATUS_LABELS, REQUEST_STATUS_STYLES, formatDate, isExpired } from './labels';
import { simpleScope } from '../../components/ui/simpleScope';
import { cardClassCompact, cardClassRoomy, inputClass, panelFlat, primaryButton, secondaryButton } from '../../components/ui/classes';

// Plan SC-06: the live wait, loaded only for ui_journeys.cliente
const RequestLiveStatus = lazy(() => import('../../components/cliente/RequestLiveStatus'));
const ResponderInfo = lazy(() => import('../../components/cliente/RequestLiveStatus').then(m => ({ default: m.ResponderInfo })));
// Plan SC-08: real free times and the address right after the accept, same switch
const LiveAccept = lazy(() => import('../../components/cliente/LiveAccept'));
const BookingAddressSheet = lazy(() => import('../../components/cliente/BookingAddressSheet'));

/** Day and times typed by the user, always in São Paulo time (not the device's zone) → the period of the booking. */
const toPeriod = (day: string, start: string, end: string) => {
  const from = saoPauloDateTime(day, start);
  const to = saoPauloDateTime(day, end);
  if (!from || !to) throw new AppError('invalid_input', { message: 'Informe o dia e os horários.' });
  if (to.getTime() <= from.getTime()) throw new AppError('invalid_input', { message: 'O horário de término precisa ser depois do início.' });
  if (from.getTime() <= Date.now()) throw new AppError('invalid_input', { message: 'Escolha um horário no futuro.' });
  return { start: from, end: to };
};

const AcceptForm: React.FC<{ proposal: ProposalWithProvider; onAccepted: (bookingId: string | null) => void; onCancel: () => void }> = ({
  proposal,
  onAccepted,
  onCancel,
}) => {
  const [day, setDay] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const prefix = `aceitar-${proposal.id}`;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const bookingId = await acceptProposal(proposal.id, toPeriod(day, start, end));
      onAccepted(bookingId);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mt-4 space-y-3 border-t border-gray-100 pt-4" noValidate>
      <p className="text-sm font-medium text-gray-800 flex items-center gap-2">
        <CalendarClock size={16} className="text-primary" aria-hidden="true" /> Quando será o atendimento?
      </p>
      <p className="text-xs text-gray-500">Horário de Brasília.</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label htmlFor={`${prefix}-dia`} className="block text-xs text-gray-600 mb-1">Dia</label>
          <input id={`${prefix}-dia`} type="date" min={todayInSaoPaulo()} className={inputClass} value={day} onChange={e => setDay(e.target.value)} required />
        </div>
        <div>
          <label htmlFor={`${prefix}-inicio`} className="block text-xs text-gray-600 mb-1">Início</label>
          <input id={`${prefix}-inicio`} type="time" className={inputClass} value={start} onChange={e => setStart(e.target.value)} required />
        </div>
        <div>
          <label htmlFor={`${prefix}-fim`} className="block text-xs text-gray-600 mb-1">Término</label>
          <input id={`${prefix}-fim`} type="time" className={inputClass} value={end} onChange={e => setEnd(e.target.value)} required />
        </div>
      </div>
      <p className="text-xs text-gray-500">
        Ao aceitar, as outras propostas deste pedido são recusadas e o atendimento é criado com este profissional.
      </p>
      <ErrorAlert error={error} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primaryButton} disabled={busy || !day || !start || !end}>
          {busy ? 'Aceitando…' : 'Confirmar e aceitar'}
        </button>
        <button type="button" className={secondaryButton} onClick={onCancel} disabled={busy}>
          Cancelar
        </button>
      </div>
    </form>
  );
};

const RequestDetail: React.FC<{ id: string; live?: boolean }> = ({ id, live = false }) => {
  const auth = useAuth();
  // Plan SC-12: the guided request asked to call and the call did not go out
  const callMissed = useSearchParams()[0].get('chamada') === 'nao';
  const result = useAsync(async () => {
    const [request, proposals] = await Promise.all([getRequest(id), listProposals(id)]);
    let status: LiveStatus | null = null;
    let responders: Responder[] = [];
    if (live) {
      // Best effort: the old screen still works if the live functions are not there yet
      [status, responders] = await Promise.all([
        getRequestLiveStatus(id).catch(() => null),
        proposals.length > 0 ? listResponders(id).catch(() => []) : Promise.resolve([]),
      ]);
    }
    // Reference time for "expired", taken when the data is read (not during render)
    return { request, proposals, status, responders, loadedAt: Date.now() };
  }, id);
  // Plan SC-14: the wait starts when the open request is seen without an answer, and ends at the first one
  const answers = live && result.data?.request.status === 'open' ? result.data.proposals.length : null;
  useEffect(() => {
    if (answers !== null) trackStep('contratar', 'novidade', answers > 0 ? 'done' : 'start', { hasAccount: true, uiVersion: 'nova' });
  }, [answers]);
  const neighborhoods = useAsync(() => (live ? listNeighborhoods() : Promise.resolve([])), `pedido-bairros:${live}`);
  const [choosing, setChoosing] = useState<string | null>(null);
  useLiveReload(['requests', 'proposals'], result.reload, {
    userId: auth.authUser?.id,
    enabled: live && result.data?.request.status === 'open' && choosing === null,
    // A live call lasts 5 minutes: who accepted shows within seconds even without the channel
    ...(result.data?.status?.call?.live ? { intervalMs: 4_000 } : {}),
  });
  const [accepted, setAccepted] = useState<{ bookingId: string | null } | null>(null);
  const [address, setAddress] = useState<'asking' | 'saved' | 'later'>('asking');

  // Shown in every branch: if reloading after the accept fails, the user still knows it worked
  const acceptedBanner = accepted && live && accepted.bookingId ? (
    <div role="status" className="bg-green-50 border border-green-100 rounded-2xl p-5 space-y-4">
      <p className="text-lg font-semibold text-green-800 flex items-center gap-2">
        <CheckCircle2 size={20} aria-hidden="true" /> {combinado.aceitoTitulo}
      </p>
      {address === 'asking' && (
        <Suspense fallback={null}>
          <BookingAddressSheet bookingId={accepted.bookingId} onSaved={() => setAddress('saved')} onSkip={() => setAddress('later')} />
        </Suspense>
      )}
      {address === 'saved' && <p className="text-base text-gray-700">{combinado.salvo}</p>}
      <Link to={`/atendimentos/${accepted.bookingId}`} className={`${primaryButton} w-full min-h-12!`}>
        {combinado.verAtendimento}
      </Link>
    </div>
  ) : accepted && (
    <div role="status" className="bg-green-50 border border-green-100 text-green-800 rounded-2xl p-4 text-sm">
      <p className="font-semibold flex items-center gap-2">
        <CheckCircle2 size={16} aria-hidden="true" /> Proposta aceita. O atendimento foi criado.
      </p>
      <Link to={accepted.bookingId ? `/atendimentos/${accepted.bookingId}` : '/atendimentos'} className="underline mt-1 inline-block">
        Ver atendimento
      </Link>
    </div>
  );

  if (result.loading && !result.data) return <PageStatus />;
  if (!result.data) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-4">
        {acceptedBanner}
        <ErrorAlert error={result.error} />
        <Link to="/pedidos" className="text-sm text-primary underline">Voltar para Meus pedidos</Link>
      </div>
    );
  }

  const { request, proposals, status, responders, loadedAt } = result.data;
  const occupationName = findOccupation(request.occupation_slug)?.name ?? request.occupation_slug;
  const neighborhoodName = neighborhoods.data?.find(n => n.id === request.neighborhood_id)?.name ?? '';
  const canAccept = request.status === 'open';

  return (
    <div className={`max-w-3xl mx-auto px-4 py-8 space-y-5${live ? ` ${simpleScope}` : ''}`}>
      <Link to="/pedidos" className="inline-flex min-h-11 items-center gap-1 text-sm text-gray-500 hover:text-primary">
        <ChevronLeft size={16} aria-hidden="true" /> Meus pedidos
      </Link>

      <header className={cardClassRoomy}>
        <div className="flex flex-wrap items-center gap-2 mb-2">
          <span className={`text-xs font-bold px-2 py-0.5 rounded-sm ${REQUEST_STATUS_STYLES[request.status]}`}>
            {REQUEST_STATUS_LABELS[request.status]}
          </span>
          {request.urgent && <span className="text-xs font-bold px-2 py-0.5 rounded-sm bg-amber-100 text-amber-800">Urgente</span>}
          <span className="text-xs text-gray-500">Feito em {formatDate(request.created_at)}</span>
        </div>
        <h1 className="text-xl font-bold text-gray-800">{occupationName}</h1>
        <p className="text-sm text-gray-700 mt-2 whitespace-pre-line break-words">{request.description}</p>
        {request.preferred_dates && <p className="text-sm text-gray-500 mt-2">Quando: {request.preferred_dates}</p>}
        {request.status === 'open' && (
          <p className="text-xs text-gray-500 mt-2">Recebe propostas até {formatDate(request.expires_at)}.</p>
        )}
      </header>

      {acceptedBanner}
      <ErrorAlert error={result.error} />

      {live && (
        <Suspense fallback={<Loading lines={2} />}>
          <RequestLiveStatus
            request={request}
            live={status}
            occupationName={occupationName}
            neighborhoodName={neighborhoodName}
            userId={auth.authUser?.id ?? null}
            loadedAt={loadedAt}
            callMissed={callMissed}
            onChanged={result.reload}
          />
        </Suspense>
      )}

      {(!live || proposals.length > 0) && (
      <section aria-labelledby="pedido-propostas">
        <h2 id="pedido-propostas" className="font-bold text-gray-800 mb-3">
          {live ? pedidoVivo.respostasTitulo(proposals.length) : `Propostas recebidas (${proposals.length})`}
        </h2>
        {proposals.length === 0 ? (
          <p className={`${panelFlat} text-sm text-gray-500 p-5`}>
            Ainda não chegaram propostas. Você recebe um aviso quando um profissional mandar a dele, se as notificações estiverem
            configuradas na plataforma.
          </p>
        ) : (
          <ul className="space-y-3">
            {proposals.map(proposal => {
              const expired = isExpired(proposal.valid_until, loadedAt);
              const acceptable = canAccept && proposal.status === 'sent' && !expired;
              return (
                <li key={proposal.id} className={cardClassCompact}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      {live ? (
                        <Suspense fallback={<p className="font-bold text-gray-900">{proposal.provider_name ?? 'Profissional'}</p>}>
                          <ResponderInfo
                            responder={responders.find(r => r.provider_id === proposal.provider_id)}
                            fallbackName={proposal.provider_name?.split(' ')[0] ?? 'Profissional'}
                            slug={proposal.provider_slug}
                          />
                        </Suspense>
                      ) : (
                        <p className="font-bold text-gray-900">{proposal.provider_name ?? 'Profissional'}</p>
                      )}
                      <p className="text-xs text-gray-500">
                        {PROPOSAL_STATUS_LABELS[proposal.status]}
                        {proposal.valid_until && ` · ${expired ? 'venceu em' : 'válida até'} ${formatDate(proposal.valid_until)}`}
                      </p>
                    </div>
                    <p className="text-lg font-bold text-gray-900">{formatCents(proposal.price_cents)}</p>
                  </div>
                  {proposal.available_from && (
                    <p className="text-sm text-gray-700 mt-2">Pode ir a partir de {formatDate(proposal.available_from)}.</p>
                  )}
                  {proposal.message && <p className="text-sm text-gray-700 mt-2 whitespace-pre-line break-words">{proposal.message}</p>}
                  {!live && proposal.provider_slug && (
                    <Link to={`/p/${proposal.provider_slug}`} className="text-xs text-primary underline mt-2 inline-block">
                      Ver página do profissional
                    </Link>
                  )}
                  {acceptable &&
                    (choosing === proposal.id && live ? (
                      <Suspense fallback={null}>
                        <LiveAccept
                          proposal={proposal}
                          request={request}
                          onCancel={() => setChoosing(null)}
                          onAccepted={bookingId => {
                            setChoosing(null);
                            setAccepted({ bookingId });
                            result.reload();
                          }}
                        />
                      </Suspense>
                    ) : choosing === proposal.id ? (
                      <AcceptForm
                        proposal={proposal}
                        onCancel={() => setChoosing(null)}
                        onAccepted={bookingId => {
                          setChoosing(null);
                          setAccepted({ bookingId });
                          result.reload();
                        }}
                      />
                    ) : (
                      <button type="button" className={`${primaryButton} mt-3`} onClick={() => setChoosing(proposal.id)}>
                        {live ? pedidoVivo.escolher : 'Aceitar proposta'}
                      </button>
                    ))}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      )}
    </div>
  );
};

const PedidoDetalhe: React.FC = () => {
  const auth = useAuth();
  const { id = '' } = useParams();
  const journey = useJourney('cliente');
  if (!backendEnabled || auth.mode !== 'backend') {
    return (
      <BackendNotice title="Pedidos online ainda não disponíveis">
        <p>Nesta versão de demonstração, os pedidos não ficam guardados no app.</p>
      </BackendNotice>
    );
  }
  return (
    <RequireSession>
      {journey.ready ? <RequestDetail key={id} id={id} live={journey.isNew} /> : <PageStatus />}
    </RequireSession>
  );
};

export default PedidoDetalhe;
