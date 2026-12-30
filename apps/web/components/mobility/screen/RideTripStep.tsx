import { Suspense, useEffect, useRef, type ComponentProps } from 'react';
import type { RideAddressFlags } from '../../../config/features';
import { caminho as t } from '../../../copy/corrida/caminho';
import { mudar } from '../../../copy/corrida/mudar';
import { lazyPiece } from '../../../lib/lazyPiece';
import { useAsync } from '../../../lib/useAsync';
import { useRideFeed } from '../../../lib/useRideLive';
import { rideSearchView } from '../../../services/rideSearch';
import { rideTripView } from '../../../services/rideTrip';
import PieceMissing from './PieceMissing';
import type ChangeTrip from './RideChangeTrip';
import RideDriverCard from './RideDriverCard';
import RideEmergencyButton from './RideEmergencyButton';
import RideForecast from './RideForecast';
import RideHelpButton from './RideHelpButton';
import RideShareButton from './RideShareButton';
import RideTripMap, { type MapChoice } from './RideTripMap';
import '../journey.css';

const RideChangeTrip = lazyPiece<ComponentProps<typeof ChangeTrip>>(() => import('./RideChangeTrip'), (_, retry) => <PieceMissing what={mudar.mudarDestino} onRetry={retry} />);

interface Props {
  leg: string;
  map: MapChoice;
  addressFlags: RideAddressFlags;
  /** The trip ended, or something else happened to it. */
  onChanged: (status: string) => void;
}

/** State "em viagem" of the ride screen (plan CP-08): the car on its way to the destination. Mount it with the leg as key. */
export default function RideTripStep({ leg, map, addressFlags, onChanged }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  const points = useAsync(() => rideSearchView(leg), leg);
  const { ready, stale, progress: trip } = useRideFeed(leg, rideTripView);
  const destination = points.data?.trip?.destination;
  const status = trip?.status;

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    // The map comes first here: the car is what the person follows
    title.current?.closest('section')?.scrollIntoView?.({ block: 'start' });
  }, []);
  const changed = useRef(onChanged);
  useEffect(() => { changed.current = onChanged; });
  useEffect(() => { if (status && status !== 'boarded') changed.current(status); }, [status]);

  return <section aria-label={t.emViagem} className="journey is-simple scroll-mt-20">
    <RideTripMap {...map} trip={trip} point={destination} marker="B" label={t.mapaDestino} action={t.verDestino} />
    <div className="journey-sheet"><div className="space-y-3">
      <h2 tabIndex={-1} ref={title} className="journey-heading scroll-mt-20">{t.emViagem}</h2>
      <p role="status">{trip?.forecast ? <RideForecast at={trip.forecast} skew={trip.skew} text={t.chegaAoDestino} /> : t.boaViagem}</p>
      {ready && stale && <p role="alert">{t.semLeitura}</p>}
      {destination && <p>{t.destino} <strong>{destination.label}</strong></p>}
      <Suspense fallback={null}>
        {points.data?.trip && <RideChangeTrip riding leg={leg} trip={points.data.trip} stops={points.data.stops} flags={addressFlags} onApplied={points.reload} />}
      </Suspense>
      {trip?.driver && <RideDriverCard leg={leg} driver={trip.driver} riding />}
      {trip?.share && <RideShareButton leg={leg} share={trip.share} skew={trip.skew} />}
      <RideHelpButton leg={leg} />
    </div>
      <RideEmergencyButton leg={leg} simulation={trip?.simulation} /></div>
  </section>;
}
