import { lazy, Suspense, useEffect, useRef } from 'react';
import type { RideAddressFlags } from '../../../config/features';
import { caminho as t } from '../../../copy/corrida/caminho';
import { clockTime } from '../../../lib/market';
import { rideDraftOf, type RideDraft } from '../../../lib/rideDraft';
import { useAsync } from '../../../lib/useAsync';
import { useRideFeed } from '../../../lib/useRideLive';
import { cancelPreview } from '../../../services/rideCancel';
import { rideSearchView } from '../../../services/rideSearch';
import { rideTripView } from '../../../services/rideTrip';
import Button from '../../ui/Button';
import RideBoardingCode from './RideBoardingCode';
import RideChat from './RideChat';
import RideDriverCard from './RideDriverCard';
import RideEmergencyButton from './RideEmergencyButton';
import RideForecast from './RideForecast';
import RideNoticeChoice from './RideNoticeChoice';
import RidePrivacyNote from './RidePrivacyNote';
import RideTripMap, { type MapChoice } from './RideTripMap';
import '../journey.css';

const RideChangeTrip = lazy(() => import('./RideChangeTrip'));
const RideCancelDialog = lazy(() => import('./RideCancelDialog'));

interface Props {
  leg: string;
  map: MapChoice;
  addressFlags: RideAddressFlags;
  canCancel: boolean;
  /** The person gave up the ride: the points go with them, to ask again (plan CP-12). */
  onCancelled: (trip: RideDraft | undefined) => void;
  /** The ride left this state: somebody got in, or it was cancelled. */
  onChanged: (status: string) => void;
  /** The full page of the ride: help, safety and cancelling. */
  onDetails: () => void;
}

/** State "a caminho" of the ride screen (plan CP-07): who comes, in which car and the code to say. Mount it with the leg as key. */
export default function RideArrivingStep({ leg, map, addressFlags, canCancel, onCancelled, onChanged, onDetails }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  const points = useAsync(() => rideSearchView(leg), leg);
  // Each change arrives by the channel of the ride; without it, a read every 5 seconds
  const { ready, stale, progress: trip } = useRideFeed(leg, rideTripView);
  const origin = points.data?.trip?.origin;
  const status = trip?.status;
  const here = !!trip?.arrived_at;
  const wait = useAsync(async () => (here ? cancelPreview(leg) : null), `${leg}:${here}`).data?.no_show_at;

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView?.({ block: 'start' });
  }, []);
  const changed = useRef(onChanged);
  useEffect(() => { changed.current = onChanged; });
  useEffect(() => { if (status && !['accepted', 'arriving'].includes(status)) changed.current(status); }, [status]);

  return <section aria-label={t.regiao} className="journey is-simple">
    <RideTripMap {...map} trip={trip} point={origin} marker="A" label={t.mapa} action={t.verMapa} />
    <div className="journey-sheet"><div className="space-y-3">
      <h2 tabIndex={-1} ref={title} className="journey-heading scroll-mt-20">{here ? t.chegou : status === 'arriving' ? t.titulo : t.confirmado}</h2>
      <p role="status">{here ? t.vaAoEmbarque : trip?.forecast ? <RideForecast at={trip.forecast} skew={trip.skew} text={t.chega} /> : t.avisa}</p>
      {here && wait && <p>{t.esperaAte(clockTime(wait))}</p>}
      {ready && stale && <p role="alert">{t.semLeitura}</p>}
      {trip?.driver ? <RideDriverCard leg={leg} driver={trip.driver} /> : trip && <p>{trip.simulation ? t.ensaio : t.semDados}</p>}
      <RideBoardingCode leg={leg} />
      {origin && <p>{t.embarque} <strong>{origin.label}</strong></p>}
      <RideChat leg={leg} />
      <Suspense fallback={null}>
        {points.data?.trip && <RideChangeTrip leg={leg} trip={points.data.trip} stops={points.data.stops} flags={addressFlags} onApplied={points.reload} />}
        {canCancel && <RideCancelDialog leg={leg} onChanged={onChanged} onCancelled={() => onCancelled(rideDraftOf(points.data?.trip))} />}
      </Suspense>
      <RideNoticeChoice />
      <Button type="button" variant="simpleSecondary" onClick={onDetails}>{t.detalhes}</Button>
    </div><RidePrivacyNote withSearch />
      <RideEmergencyButton leg={leg} simulation={trip?.simulation !== false} /></div>
  </section>;
}
