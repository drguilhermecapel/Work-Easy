import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, ChevronLeft } from 'lucide-react';
import { findOccupation } from '../../catalog';
import PieceOffline from '../../components/cliente/PieceOffline';
import RequestAnswers from '../../components/cliente/RequestAnswers';
import RequestLiveStatus from '../../components/cliente/RequestLiveStatus';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import { simpleButton } from '../../components/ui/classes';
import Loading from '../../components/ui/Loading';
import { simpleScope } from '../../components/ui/simpleScope';
import { useAuth } from '../../contexts/AuthContext';
import { combinado } from '../../copy/cliente/combinado';
import { meusServicos } from '../../copy/cliente/meusServicos';
import { pedidoVivo as t } from '../../copy/cliente/pedidoVivo';
import { focusOnMount } from '../../lib/focusOnMount';
import { trackStep } from '../../lib/journey';
import { lazyPiece } from '../../lib/lazyPiece';
import { todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { useLiveReload } from '../../lib/useLiveReload';
import { listMyRequestBookings } from '../../services/bookings';
import { listNeighborhoods } from '../../services/neighborhoods';
import { getRequest, getRequestLiveStatus, listProposals, listResponders, type RequestLiveStatus as LiveAnswer } from '../../services/requests';
import type { RequestRow } from '../../services/types';
import { isExpired } from './labels';
import { chosenDay } from './meusServicosList';
import { momentOf, placeName, whenInWords, writtenWords } from './pedidoVivoModel';

// Plan SC-06: one request on the simple screens (ui_journeys.cliente). The answers come first while there is one to
// choose; without it, first comes the card that says what is going on.

/** Without the file of the address the choice still stands: on to what was agreed, which asks for the address too. */
const AddressLater: React.FC<{ onSkip?: () => void }> = ({ onSkip }) => {
  useEffect(() => onSkip?.(), [onSkip]);
  return null;
};
// Plan SC-08: the address, asked right after the choice
const BookingAddressSheet = lazyPiece(() => import('../../components/cliente/BookingAddressSheet'), ({ onSkip }) => <AddressLater onSkip={onSkip} />);
// Few people edit, and the form brings the guided request with it
const EditRequestForm = lazyPiece(() => import('../../components/cliente/EditRequestForm'), ({ onDone }) => <PieceOffline onBack={() => onDone(null)} />);

/** Right after the choice: the address, asked once, and the way to what was agreed. */
const Accepted: React.FC<{ bookingId: string | null }> = ({ bookingId }) => {
  const [address, setAddress] = useState<'asking' | 'saved' | 'later'>('asking');
  return (
    <div className="space-y-4 rounded-2xl border border-green-100 bg-green-50 p-5">
      <h2 ref={focusOnMount} tabIndex={-1} className="flex items-center gap-2 text-lg font-bold text-green-800 focus:outline-hidden">
        <CheckCircle2 size={22} className="shrink-0" aria-hidden="true" /> {combinado.aceitoTitulo}
      </h2>
      {bookingId && address === 'asking' ? (
        <Suspense fallback={<Loading />}>
          <BookingAddressSheet bookingId={bookingId} onSaved={() => setAddress('saved')} onSkip={() => setAddress('later')} />
        </Suspense>
      ) : (
        <>
          {address === 'saved' && (
            <p ref={focusOnMount} tabIndex={-1} className="text-base text-gray-700 focus:outline-hidden">
              {combinado.salvo}
            </p>
          )}
          <Link
            ref={address === 'later' ? focusOnMount : undefined}
            to={bookingId ? `/atendimentos/${bookingId}` : '/meus-servicos'}
            className={simpleButton}
          >
            {combinado.verAtendimento}
          </Link>
        </>
      )}
    </div>
  );
};

const PedidoAoVivo: React.FC<{ id: string }> = ({ id }) => {
  const auth = useAuth();
  const userId = auth.authUser?.id ?? null;
  // Plan SC-12: the guided request asked to call and the call did not go out
  const callMissed = useSearchParams()[0].get('chamada') === 'nao';
  // On a weak network one read may fail and the next one work: the card must not change its story in between
  const lastLive = useRef<LiveAnswer | null>(null);
  const result = useAsync(async () => {
    // Best effort, except the first two: the request still shows if one of the others does not answer
    const [request, proposals, live] = await Promise.all([
      getRequest(id),
      listProposals(id),
      getRequestLiveStatus(id).catch(() => lastLive.current),
    ]);
    const [responders, bookings] = await Promise.all([
      proposals.length > 0 ? listResponders(id).catch(() => []) : [],
      request.status === 'matched' && userId ? listMyRequestBookings(userId, [id]).catch(() => []) : [],
    ]);
    lastLive.current = live;
    // Reference time for "expired", taken when the data is read (not during render)
    return { request, proposals, live, responders, bookingId: bookings[0]?.id ?? null, loadedAt: Date.now() };
  }, id);
  const neighborhoods = useAsync(listNeighborhoods, 'pedido-bairros');
  const [patient, setPatient] = useState(true);
  useEffect(() => {
    const timer = setTimeout(() => setPatient(false), 3_000);
    return () => clearTimeout(timer);
  }, []);
  // Her own change shows at once: the next read may take long, or fail
  const [changed, setChanged] = useState<{ request: RequestRow; at: number } | null>(null);
  const [edit, setEdit] = useState<'open' | 'saved' | 'left' | null>(null);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<{ bookingId: string | null } | null>(null);

  const answered = result.data?.request.status === 'open' ? result.data.proposals.length > 0 : null;
  // Plan SC-14: the wait starts when the open request is seen without an answer, and ends at the first one
  useEffect(() => {
    if (answered !== null) trackStep('contratar', 'novidade', answered ? 'done' : 'start', { hasAccount: true, uiVersion: 'nova' });
  }, [answered]);
  useLiveReload(['requests', 'proposals'], result.reload, {
    userId,
    enabled: result.data?.request.status === 'open' && choosing === null,
    // A live call lasts 5 minutes: who accepted shows within seconds even without the channel
    ...(result.data?.live?.call?.live ? { intervalMs: 4_000 } : {}),
  });

  const back = (
    <Link to="/meus-servicos" className="inline-flex min-h-11 items-center gap-1 text-base text-gray-600 hover:text-primary">
      <ChevronLeft size={18} aria-hidden="true" /> {meusServicos.title}
    </Link>
  );
  const page = `mx-auto max-w-3xl space-y-4 px-4 py-4 ${simpleScope}`;

  // The bairro is in the title of the card: both reads arrive together, so the title does not change under the eyes.
  // That the request was sent matters more: past a moment it shows without the bairro
  if ((result.loading && !result.data) || (patient && neighborhoods.loading && !neighborhoods.data)) return <PageStatus />;
  if (!result.data) {
    return (
      <div className={page}>
        {back}
        {/* The way out of a request that is not there is the link above */}
        <ErrorAlert error={result.error} withAction={result.error?.code !== 'not_found'} onRetry={result.reload} />
      </div>
    );
  }

  const { proposals, live, responders, bookingId, loadedAt } = result.data;
  const request = changed && changed.at > loadedAt ? changed.request : result.data.request;
  const occupationName = findOccupation(request.occupation_slug)?.name ?? request.occupation_slug;
  const neighborhoodName = neighborhoods.data?.find(n => n.id === request.neighborhood_id)?.name ?? '';
  const day = chosenDay(request);
  // "O quanto antes" already says it is urgent
  const urgent = request.urgent && (day || !request.wanted_day);
  const place = placeName(request.description, occupationName, neighborhoodName);
  const written = writtenWords(request.description, occupationName, neighborhoodName);

  const received = proposals.filter(p => p.status === 'sent' || p.status === 'accepted');
  const moment = momentOf(request, live, received.some(p => !isExpired(p.valid_until, loadedAt)), loadedAt);
  const open = !['matched', 'closed', 'canceled'].includes(moment);
  const chosen = proposals.find(p => p.status === 'accepted');
  // Once someone is chosen the booking is what matters; an answer taken back matters only while the person waits
  const shown = moment === 'matched' ? [] : open ? proposals : received;

  const onChanged = (row?: RequestRow) => {
    if (row) setChanged({ request: row, at: Date.now() });
    result.reload();
  };
  const answers = shown.length > 0 && (
    <RequestAnswers
      request={request}
      proposals={shown}
      responders={responders}
      open={open}
      loadedAt={loadedAt}
      choosing={choosing}
      onChoose={setChoosing}
      onAccepted={booking => {
        setChoosing(null);
        setAccepted({ bookingId: booking });
        result.reload();
      }}
    />
  );

  return (
    <div className={page}>
      {back}
      <header>
        <h1 className="text-2xl font-bold text-gray-800">{occupationName}</h1>
        <p className="text-base text-gray-700">
          {[place, whenInWords(request), urgent && t.urgente].filter(Boolean).join(' · ')}
        </p>
      </header>
      <ErrorAlert error={result.error} withAction onRetry={result.reload} />

      {accepted ? (
        <Accepted bookingId={accepted.bookingId} />
      ) : open && edit === 'open' ? (
        <Suspense fallback={<Loading />}>
          <EditRequestForm
            request={request}
            occupationName={occupationName}
            neighborhoodName={neighborhoodName}
            locked={received.length > 0}
            onDone={saved => {
              setEdit(saved ? 'saved' : 'left');
              if (saved) onChanged(saved);
            }}
          />
        </Suspense>
      ) : (
        <>
          {moment === 'answered' && answers}
          <RequestLiveStatus
            request={request}
            live={live}
            moment={moment}
            answered={received.length > 0}
            chosenName={responders.find(r => r.provider_id === chosen?.provider_id)?.first_name ?? chosen?.provider_name?.split(' ')[0] ?? ''}
            bookingId={bookingId}
            occupationName={occupationName}
            neighborhoodName={place}
            userId={userId}
            loadedAt={loadedAt}
            dayPassed={(day ?? '9999') < todayInSaoPaulo(new Date(loadedAt))}
            callMissed={callMissed}
            onEdit={() => setEdit('open')}
            edited={edit === 'open' ? null : edit}
            onChanged={onChanged}
          />
          {moment !== 'answered' && answers}
          {written && (
            <section aria-labelledby="pedido-contou" className="space-y-1">
              <h2 id="pedido-contou" className="text-lg font-bold text-gray-800">
                {t.contou}
              </h2>
              <p className="text-base text-gray-700 whitespace-pre-line break-words">{written}</p>
            </section>
          )}
        </>
      )}
    </div>
  );
};

export default PedidoAoVivo;
