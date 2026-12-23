import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import ErrorAlert from '../../components/ErrorAlert';
import DirectRideRequest from '../../components/mobility/DirectRideRequest';
import RideMoreOptions from '../../components/mobility/screen/RideMoreOptions';
import RideNoNetwork from '../../components/mobility/screen/RideNoNetwork';
import RideNotifyMe from '../../components/mobility/screen/RideNotifyMe';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import { preco, tela as t, viagem } from '../../copy/corrida/tela';
import { trackStep } from '../../lib/journey';
import type { RideDraft } from '../../lib/rideDraft';
import { useAsync } from '../../lib/useAsync';
import { DEFAULT_SETTINGS, loadPublicSettings } from '../../config/features';
import { guestPriceOpen } from '../../services/rideEstimate';
import { externalRideDirectPublic } from '../../services/rideInterest';
import { rideNoticePending } from '../../services/rideRequest';
import { arrivingLeg, boardedLeg, searchingLeg, unansweredLeg } from '../../services/rideSearch';
import { getRideDashboard } from '../../services/rides';
import { rideScreenState } from './rideScreenState';

// Loads only for a ride already asked for
const RideSearchingStep = lazy(() => import('../../components/mobility/screen/RideSearchingStep'));
const RideArrivingStep = lazy(() => import('../../components/mobility/screen/RideArrivingStep'));
const RideTripStep = lazy(() => import('../../components/mobility/screen/RideTripStep'));
const RidePayStep = lazy(() => import('../../components/mobility/screen/RidePayStep'));
const RideEndStep = lazy(() => import('../../components/mobility/screen/RideEndStep'));
const RideHistory = lazy(() => import('../../components/mobility/screen/RideHistory'));

interface Props {
  guest: boolean;
  offlineDemo: boolean;
  userId: string;
  destination: string;
  resumed?: RideDraft;
  /** The current passenger page: a ride under way, a price waiting for an answer, and a request that needs somebody else. */
  legacy: (trip?: RideDraft) => ReactNode;
}

/**
 * The single ride screen (plan CP-01), behind `ui_journeys.corrida`. One state at a time, read from the server:
 * the points first, then the price (plan CP-04), other apps or an honest "not here yet". No links to modalities, family, company, fleet,
 * rehearsal or the example; driving sits under "Mais opções".
 */
export default function RideScreen({ guest, offlineDemo, userId, destination, resumed, legacy }: Props) {
  const signedIn = !guest && !offlineDemo;
  const dashboard = useAsync(() => signedIn ? getRideDashboard() : Promise.resolve(null), JSON.stringify([signedIn, userId]));
  // Plan CP-03: other apps for a visitor, only while the server lists them (decision 18 switch). A failed read
  // leaves the visitor as before: choose the points, then sign in.
  const visitorApps = useAsync(() => guest && !offlineDemo ? externalRideDirectPublic().catch(() => []) : Promise.resolve([]),
    JSON.stringify([guest, offlineDemo]));
  // Plan CP-04: whether a visitor may see the price. A failed read keeps it closed, and no point is sent.
  const visitorPrice = useAsync(() => guest && !offlineDemo ? guestPriceOpen().catch(() => false) : Promise.resolve(false),
    'price' + JSON.stringify([guest, offlineDemo]));
  // The passenger went on to the current page: with the points just priced, or only to see their rides.
  const [left, setLeft] = useState<{ trip?: RideDraft } | null>(null);
  // Plan CP-06: the search that ended on this screen, while its ways out show, and after the person left them.
  const [over, setOver] = useState<{ leg: string; left?: 'price' | 'cancelled' | 'dropped' } | null>(null);
  // Plan CP-07: the ride whose full page is open.
  const [details, setDetails] = useState('');
  // Plan CP-08: the map opened with a tap stays open until the end; the trip that ended here goes on to the end step (plan CP-11).
  const [mapOpen, setMapOpen] = useState(false);
  const [ended, setEnded] = useState('');
  const [back, setBack] = useState<RideDraft>();
  // Plan CP-10: the ride being paid stays on the screen to say that it was paid; then it is not asked for again.
  const [paying, setPaying] = useState('');
  const [paidLeg, setPaidLeg] = useState('');
  // Plan CP-11: the list of finished trips, or the one of them that is open
  const [trips, setTrips] = useState<{ leg?: string } | null>(null);
  // Plan CP-02: address switches of decision 18 (all off by default). Until read, the defaults apply.
  const settings = useAsync(() => loadPublicSettings().catch(() => DEFAULT_SETTINGS), 'ride-address');
  // Plan CP-05: the notice of the first ride. Until read, or if the read fails, it shows.
  const notice = useAsync(() => signedIn ? rideNoticePending(userId).catch(() => true) : Promise.resolve(true), 'aviso' + JSON.stringify([signedIn, userId]));
  const state = rideScreenState({ guest, offlineDemo, userId, dashboard: dashboard.data, endedLeg: over?.leg, paidLeg });
  const unpaid = state === 'pagar' ? dashboard.data?.unpaid_leg : null;
  if (unpaid && unpaid !== paying) {
    setPaying(unpaid);
    setEnded('');
  }
  // Plan DM-03: the server may end the search first. The leg followed here keeps its ways out on the screen.
  const [followed, setFollowed] = useState('');
  const looking = state === 'buscando' ? searchingLeg(dashboard.data?.rides, userId)?.id : undefined;
  if (looking && looking !== followed) setFollowed(looking);
  if (!looking && followed && over?.leg !== followed && unansweredLeg(dashboard.data?.rides, userId)?.id === followed) setOver({ leg: followed });
  const searched = useRef(false);
  useEffect(() => {
    if (searched.current && (state === 'a_caminho' || state === 'em_viagem')) trackStep('corrida', 'motorista', 'done', { hasAccount: true, uiVersion: 'nova' });
    searched.current = state === 'buscando';
  }, [state]);
  if (!state) {
    if (dashboard.loading || !dashboard.error) return <div className="mx-auto max-w-xl px-4 py-8"><Loading label={t.carregando} lines={2} /></div>;
    return <div className="mx-auto max-w-xl space-y-3 px-4 py-8">
      <ErrorAlert error={dashboard.error} />
      <Button type="button" variant="simple" onClick={dashboard.reload}>{t.tentarDeNovo}</Button>
    </div>;
  }
  const priced = state === 'com_rede' || (state === 'visitante' && visitorPrice.data === true);
  const arriving = state === 'a_caminho' ? arrivingLeg(dashboard.data?.rides, userId) : null;
  const riding = state === 'em_viagem' ? boardedLeg(dashboard.data?.rides, userId) : null;
  if (state === 'em_viagem' && !riding) return <>{legacy()}</>;
  const active = arriving ?? riding;
  const pay = active || state === 'buscando' ? '' : paying;
  if (state === 'com_pedido' && !pay) return <>{legacy()}</>;
  const map = { open: mapOpen, onOpen: () => setMapOpen(true) };
  const end = active || pay || state === 'buscando' ? '' : ended;
  const page = active?.id ?? (pay || end || trips?.leg);
  if (page && details === page) return <>
    <div className="mx-auto max-w-5xl px-4 pt-4 sm:px-8">
      <Button type="button" variant="simpleSecondary" onClick={() => { setDetails(''); dashboard.reload(); }}>{riding ? viagem.voltarViagem : active ? viagem.voltar : pay ? viagem.voltarPagamento : viagem.voltarResumo}</Button>
    </div>
    {legacy()}
  </>;
  if (pay) return <>
    <h1 className="sr-only">{t.titulo}</h1>
    <Suspense fallback={<div className="mx-auto max-w-xl px-4 py-8"><Loading label={viagem.pagamento} lines={2} /></div>}><RidePayStep key={pay} leg={pay} simulation={dashboard.data?.simulation !== false}
      onPaid={() => { setPaidLeg(pay); setPaying(''); setEnded(pay); dashboard.reload(); }}
      onDetails={() => setDetails(pay)}
      onAnother={() => { setPaidLeg(pay); setPaying(''); setLeft(null); dashboard.reload(); }} /></Suspense>
  </>;
  if (end) return <>
    <h1 className="sr-only">{t.titulo}</h1>
    {/* The next read may bring a Pix to pay, which comes first */}
    {dashboard.loading && paidLeg !== end ? <div className="mx-auto max-w-xl px-4 py-8"><Loading label={viagem.resumo} lines={2} /></div>
      : <Suspense fallback={<div className="mx-auto max-w-xl px-4 py-8"><Loading label={viagem.resumo} lines={2} /></div>}><RideEndStep key={end} leg={end} paid={paidLeg === end}
        onDetails={() => setDetails(end)} onLeave={() => { setEnded(''); setLeft(null); dashboard.reload(); }} /></Suspense>}
  </>;
  const addressFlags = (settings.data ?? DEFAULT_SETTINGS).rideAddress;
  if (riding) return <>
    <h1 className="sr-only">{t.titulo}</h1>
    <Suspense fallback={<div className="mx-auto max-w-xl px-4 py-8"><Loading label={viagem.carregando} lines={2} /></div>}><RideTripStep key={riding.id} leg={riding.id} map={map} addressFlags={addressFlags}
      onDetails={() => setDetails(riding.id)}
      onChanged={status => {
        if (status === 'completed') setEnded(riding.id);
        dashboard.reload();
      }} /></Suspense>
  </>;
  if (arriving) return <>
    <h1 className="sr-only">{t.titulo}</h1>
    <Suspense fallback={<div className="mx-auto max-w-xl px-4 py-8"><Loading label={viagem.carregando} lines={2} /></div>}><RideArrivingStep key={arriving.id} leg={arriving.id} map={map} addressFlags={addressFlags} canCancel={arriving.can_cancel}
      onCancelled={trip => { setBack(trip); setLeft(null); setOver({ leg: arriving.id, left: 'cancelled' }); dashboard.reload(); }}
      onDetails={() => setDetails(arriving.id)}
      onChanged={status => {
        if (status === 'cancelled') { setLeft(null); setOver({ leg: arriving.id, left: 'dropped' }); }
        dashboard.reload();
      }} /></Suspense>
  </>;
  const searching = state === 'buscando' ? searchingLeg(dashboard.data?.rides, userId) : null;
  const search = searching?.id ?? (over && !over.left ? over.leg : null);
  if (search) return <>
    <h1 className="sr-only">{t.titulo}</h1>
    <Suspense fallback={<div className="mx-auto max-w-xl px-4 py-8"><Loading label={viagem.procurando} lines={2} /></div>}><RideSearchingStep key={search} userId={userId} leg={search} noDriver={searching?.dispatch_state === 'no_driver'} ended={!searching}
      external={dashboard.data?.external_direct === true} loading={dashboard.loading} onReload={dashboard.reload}
      onEnded={() => setOver({ leg: search })}
      onLeave={(trip, cancelled) => {
        setBack(trip);
        setLeft(null);
        setOver({ leg: search, left: cancelled ? 'cancelled' : 'price' });
        dashboard.reload();
      }} /></Suspense>
  </>;
  if (state === 'com_rede' && trips) return <>
    <h1 className="sr-only">{t.titulo}</h1>
    <Suspense fallback={<div className="mx-auto max-w-xl px-4 py-8"><Loading label={viagem.resumo} lines={2} /></div>}>
      {trips.leg ? <RideEndStep key={trips.leg} leg={trips.leg} listed onDetails={() => setDetails(trips.leg ?? '')} onLeave={() => setTrips({})} />
        : <RideHistory rides={dashboard.data?.rides ?? []} onOpen={leg => setTrips({ leg })} onOthers={() => { setTrips(null); setLeft({}); }} onBack={() => setTrips(null)} />}
    </Suspense>
  </>;
  if (state === 'com_rede' && left) return <>
    <div className="mx-auto max-w-5xl px-4 pt-4 sm:px-8">
      <Button type="button" variant="simpleSecondary" onClick={() => { setBack(left.trip); setLeft(null); dashboard.reload(); }}>{preco.voltarAoPreco}</Button>
    </div>
    {legacy(left.trip)}
  </>;
  return <>
    <h1 className="sr-only">{t.titulo}</h1>
    {over?.left && over.left !== 'price' && <p role="status" className="mx-auto w-full max-w-xl px-4 pt-4">{over.left === 'dropped' ? viagem.cancelada : viagem.buscaCancelada}</p>}
    {state === 'sem_rede' ? <RideNoNetwork><RideNotifyMe guest={false} primary /></RideNoNetwork> : <>
      <DirectRideRequest simple guest={state === 'visitante'} offlineDemo={state === 'demo'}
        priced={priced} onContinue={trip => setLeft({ trip })}
        onRequested={state === 'com_rede' && dashboard.data?.dispatch_enabled ? () => { setPaidLeg(''); setOver(ended => ended && { ...ended, left: 'price' }); dashboard.reload(); } : undefined} notice={notice.data ?? true}
        direct={state === 'outros_apps' || (state === 'com_rede' && dashboard.data?.external_direct === true) || (state === 'visitante' && (visitorApps.data?.length ?? 0) > 0)}
        initial={back ?? resumed} destination={destination} addressFlags={addressFlags} />
      {state === 'com_rede' && <div className="mx-auto w-full max-w-xl px-4 pb-4">
        <Button type="button" variant="simpleSecondary" onClick={() => setTrips({})}>{preco.minhasCorridas}</Button>
      </div>}
      {state !== 'demo' && !priced && <div className="mx-auto w-full max-w-xl px-4 pb-4"><RideNotifyMe guest={state === 'visitante'} /></div>}
    </>}
    <RideMoreOptions guest={!signedIn} />
  </>;
}
