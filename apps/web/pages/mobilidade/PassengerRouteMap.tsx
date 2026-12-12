import { lazy, Suspense } from 'react';
import { db, unwrapMaybe } from '../../services/client';
import type { RouteDetail } from '../../services/rideLocalMap';
import type { RideLeg } from '../../services/rides';
import { useAsync } from '../../lib/useAsync';

const LocalRideMap = lazy(() => import('../../components/mobility/LocalRideMap'));

export default function PassengerRouteMap({ leg, revision }: { leg: RideLeg; revision: number }) {
  const detail = useAsync(async () => unwrapMaybe<RouteDetail>(
    await db().rpc('ride_navigation_data', { p_leg: leg.id }),
  ), JSON.stringify([leg.id, revision]), { keepDataOnError: false });
  const geometry = detail.data?.geometry;
  if (geometry?.type !== 'LineString' || geometry.coordinates.length < 2) return null;
  const first = geometry.coordinates[0];
  const last = geometry.coordinates[geometry.coordinates.length - 1];
  return <div className="bg-white p-2 text-slate-800 sm:p-3">
    <Suspense fallback={<p role="status" className="p-2">Carregando mapa…</p>}>
      <LocalRideMap label="Percurso da viagem atual" points={[
        { lng: first[0], lat: first[1], label: leg.origin },
        { lng: last[0], lat: last[1], label: leg.destination },
      ]} route={geometry.coordinates} />
    </Suspense>
  </div>;
}
