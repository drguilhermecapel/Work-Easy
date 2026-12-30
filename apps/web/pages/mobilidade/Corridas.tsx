import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import PageStatus from '../../components/PageStatus';
import RequireSession from '../../components/RequireSession';
import { RideDisplayMode } from '../../components/mobility/safety/common';
import RideLoading from '../../components/mobility/screen/RideLoading';
import RideNoNetwork from '../../components/mobility/screen/RideNoNetwork';
import Loading from '../../components/ui/Loading';
import { useAuth } from '../../contexts/AuthContext';
import { trackStep } from '../../lib/journey';
import { readRideDraft, releaseRideDraft, type RideDraft } from '../../lib/rideDraft';
import { cleanRideDestination, RIDE_DESTINATION_PARAM } from '../../lib/rideEntry';
import { backendEnabled } from '../../lib/supabase';
import { pageTitle, useDocumentTitle } from '../../lib/useDocumentTitle';
import { useRideNetwork } from '../../lib/useRideNetwork';
import { secondary } from './rideLabels';

const Ensaio = lazy(() => import('./Ensaio'));
// Plan CP-01: the single ride screen
const RideScreen = lazy(() => import('./RideScreen'));
const PassengerArea = lazy(() => import('./PassengerArea'));

interface EntryProps { guest: boolean; offlineDemo: boolean; userId: string; destination: string; draft?: RideDraft }

/**
 * The single ride screen behind one reading of the network (DD235): a visitor learns that it is closed before any address
 * is asked, and a server that does not answer is said to be so, never shown as an open form.
 */
function SimpleRide({ guest, offlineDemo, userId, destination, draft }: EntryProps) {
  const network = useRideNetwork();
  if (guest && !network.open) return <>
    <h1 className="sr-only">Sua corrida</h1>
    {network.loading || network.failed
      ? <div className="mx-auto max-w-xl px-4 py-8"><RideLoading failed={network.failed} onRetry={network.retry} /></div>
      : <RideNoNetwork guest />}
  </>;
  const screen = <Suspense fallback={<div className="mx-auto max-w-xl px-4 py-8"><Loading lines={2} /></div>}>
    <RideScreen guest={guest} offlineDemo={offlineDemo} userId={userId} network={network} destination={destination} resumed={draft}
      legacy={trip => <PassengerArea id={null} userId={userId} destination={trip ? '' : destination} resumed={trip ?? draft}
        planned={trip?.origin && trip.destination ? { origin: trip.origin, destination: trip.destination, instruction: trip.instruction } : undefined} />} />
  </Suspense>;
  return guest || offlineDemo ? screen : <RequireSession>{screen}</RequireSession>;
}

function RideEntry({ guest, offlineDemo, id, userId }: {
  guest: boolean; offlineDemo: boolean; id: string | null; userId: string;
}) {
  const [query, setQuery] = useSearchParams();
  const handle = id ? null : query.get('retomar');
  const [draft] = useState(() => readRideDraft(handle));
  const [destination] = useState(() => id ? '' : cleanRideDestination(query.get(RIDE_DESTINATION_PARAM)));
  useEffect(() => {
    if (id || (!query.has(RIDE_DESTINATION_PARAM) && !handle)) return;
    releaseRideDraft(handle);
    setQuery(current => {
      const next = new URLSearchParams(current);
      next.delete(RIDE_DESTINATION_PARAM);
      next.delete('retomar');
      return next;
    }, { replace: true });
  }, [id, query, handle, setQuery]);
  if (!id) return <SimpleRide guest={guest} offlineDemo={offlineDemo} userId={userId} destination={destination} draft={draft} />;
  // A professional's transport to a booking
  return <RequireSession>
    <Suspense fallback={<PageStatus />}><PassengerArea id={id} userId={userId} /></Suspense>
    <RideDisplayMode />
  </RequireSession>;
}

export default function Corridas() {
  useDocumentTitle(pageTitle('Corrida'));
  const auth = useAuth();
  const { id } = useParams();
  const [query] = useSearchParams();
  const offlineDemo = !backendEnabled || auth.mode !== 'backend';
  // FD-01: the ride journey starts when the ride screen opens with a backend, before any early return
  const measuring = !offlineDemo && !id && !auth.loading;
  useEffect(() => {
    if (measuring) trackStep('corrida', 'jornada', 'start', { hasAccount: auth.isAuthenticated });
    // once per visit; signing in on the way does not start a new journey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measuring]);
  // The address of before; whether the example is shown is decided there
  if (!id && query.get('exemplo') === '1') return <Navigate to="/corridas/ensaio" replace />;
  if (id && offlineDemo) return <Suspense fallback={<PageStatus />}>
    <Link to="/corridas" className={secondary}>Voltar às corridas</Link>
    <Ensaio />
  </Suspense>;
  if (!offlineDemo && auth.loading) return <PageStatus />;
  const guest = !id && !offlineDemo && !auth.isAuthenticated;
  const userId = auth.authUser?.id ?? '';
  return <RideEntry key={JSON.stringify([userId, id, guest, offlineDemo])} guest={guest}
    offlineDemo={offlineDemo} userId={userId} id={id ?? null} />;
}
