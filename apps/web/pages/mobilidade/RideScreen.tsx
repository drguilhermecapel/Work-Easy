import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import ErrorAlert from '../../components/ErrorAlert';
import DirectRideRequest from '../../components/mobility/DirectRideRequest';
import RideMoreOptions from '../../components/mobility/screen/RideMoreOptions';
import RideNoNetwork from '../../components/mobility/screen/RideNoNetwork';
import RideNotifyMe from '../../components/mobility/screen/RideNotifyMe';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import { busca, preco, tela as t } from '../../copy/corrida/tela';
import { trackStep } from '../../lib/journey';
import type { RideDraft } from '../../lib/rideDraft';
import { useAsync } from '../../lib/useAsync';
import { DEFAULT_SETTINGS, loadPublicSettings } from '../../config/features';
import { guestPriceOpen } from '../../services/rideEstimate';
import { externalRideDirectPublic } from '../../services/rideInterest';
import { rideNoticePending } from '../../services/rideRequest';
import { searchingLeg } from '../../services/rideSearch';
import { getRideDashboard } from '../../services/rides';
import { rideScreenState } from './rideScreenState';

// Loads only for a ride already asked for
const RideSearchingStep = lazy(() => import('../../components/mobility/screen/RideSearchingStep'));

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
  const [over, setOver] = useState<{ leg: string; left?: 'price' | 'cancelled' } | null>(null);
  const [back, setBack] = useState<RideDraft>();
  // Plan CP-02: address switches of decision 18 (all off by default). Until read, the defaults apply.
  const settings = useAsync(() => loadPublicSettings().catch(() => DEFAULT_SETTINGS), 'ride-address');
  // Plan CP-05: the notice of the first ride. Until read, or if the read fails, it shows.
  const notice = useAsync(() => signedIn ? rideNoticePending(userId).catch(() => true) : Promise.resolve(true), 'aviso' + JSON.stringify([signedIn, userId]));
  const state = rideScreenState({ guest, offlineDemo, userId, dashboard: dashboard.data, endedLeg: over?.leg });
  const searched = useRef(false);
  useEffect(() => {
    if (searched.current && state === 'em_viagem') trackStep('corrida', 'motorista', 'done', { hasAccount: true, uiVersion: 'nova' });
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
  if (state === 'em_viagem' || state === 'com_pedido') return <>{legacy()}</>;
  const searching = state === 'buscando' ? searchingLeg(dashboard.data?.rides, userId) : null;
  const search = searching?.id ?? (over && !over.left ? over.leg : null);
  if (search) return <>
    <h1 className="sr-only">{t.titulo}</h1>
    <Suspense fallback={<div className="mx-auto max-w-xl px-4 py-8"><Loading label={busca.titulo} lines={2} /></div>}><RideSearchingStep key={search} userId={userId} leg={search} noDriver={searching?.dispatch_state === 'no_driver'} ended={!searching}
      external={dashboard.data?.external_direct === true} loading={dashboard.loading} onReload={dashboard.reload}
      onEnded={() => setOver({ leg: search })}
      onLeave={(trip, cancelled) => {
        setBack(trip);
        setLeft(null);
        setOver({ leg: search, left: cancelled ? 'cancelled' : 'price' });
        dashboard.reload();
      }} /></Suspense>
  </>;
  if (state === 'com_rede' && left) return <>
    <div className="mx-auto max-w-5xl px-4 pt-4 sm:px-8">
      <Button type="button" variant="simpleSecondary" onClick={() => { setBack(left.trip); setLeft(null); dashboard.reload(); }}>{preco.voltarAoPreco}</Button>
    </div>
    {legacy(left.trip)}
  </>;
  return <>
    <h1 className="sr-only">{t.titulo}</h1>
    {over?.left === 'cancelled' && <p role="status" className="mx-auto w-full max-w-xl px-4 pt-4">{busca.cancelado}</p>}
    {state === 'sem_rede' ? <RideNoNetwork><RideNotifyMe guest={false} primary /></RideNoNetwork> : <>
      <DirectRideRequest simple guest={state === 'visitante'} offlineDemo={state === 'demo'}
        priced={priced} onContinue={trip => setLeft({ trip })}
        onRequested={state === 'com_rede' && dashboard.data?.dispatch_enabled ? dashboard.reload : undefined} notice={notice.data ?? true}
        direct={state === 'outros_apps' || (state === 'com_rede' && dashboard.data?.external_direct === true) || (state === 'visitante' && (visitorApps.data?.length ?? 0) > 0)}
        initial={back ?? resumed} destination={destination} addressFlags={(settings.data ?? DEFAULT_SETTINGS).rideAddress} />
      {state === 'com_rede' && <div className="mx-auto w-full max-w-xl px-4 pb-4">
        <Button type="button" variant="simpleSecondary" onClick={() => setLeft({})}>{preco.minhasCorridas}</Button>
      </div>}
      {state !== 'demo' && !priced && <div className="mx-auto w-full max-w-xl px-4 pb-4"><RideNotifyMe guest={state === 'visitante'} /></div>}
    </>}
    <RideMoreOptions guest={!signedIn} />
  </>;
}
