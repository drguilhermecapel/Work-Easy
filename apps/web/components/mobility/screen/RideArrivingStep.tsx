import { Suspense, useEffect, useRef, type ComponentProps } from 'react';
import type { RideAddressFlags } from '../../../config/features';
import { caminho as t } from '../../../copy/corrida/caminho';
import { cancelar, mudar } from '../../../copy/corrida/mudar';
import { lazyPiece } from '../../../lib/lazyPiece';
import { clockTime } from '../../../lib/market';
import { rideDraftOf, type RideDraft } from '../../../lib/rideDraft';
import { useAsync } from '../../../lib/useAsync';
import { useRideFeed } from '../../../lib/useRideLive';
import { cancelPreview } from '../../../services/rideCancel';
import { rideSearchView } from '../../../services/rideSearch';
import { rideTripView } from '../../../services/rideTrip';
import PieceMissing from './PieceMissing';
import RideBoardingCode from './RideBoardingCode';
import type CancelDialog from './RideCancelDialog';
import type ChangeTrip from './RideChangeTrip';
import RideChat from './RideChat';
import RideDriverCard from './RideDriverCard';
import RideEmergencyButton from './RideEmergencyButton';
import RideForecast from './RideForecast';
import RideHelpButton from './RideHelpButton';
import RideNoticeChoice from './RideNoticeChoice';
import RideTripMap, { type MapChoice } from './RideTripMap';
import '../journey.css';

const RideChangeTrip = lazyPiece<ComponentProps<typeof ChangeTrip>>(() => import('./RideChangeTrip'), (_, retry) => <PieceMissing what={mudar.mudarDestino} onRetry={retry} />);
const RideCancelDialog = lazyPiece<ComponentProps<typeof CancelDialog>>(() => import('./RideCancelDialog'), (_, retry) => <PieceMissing what={cancelar.botao} onRetry={retry} />);

interface Props {
  leg: string;
  map: MapChoice;
  addressFlags: RideAddressFlags;
  canCancel: boolean;
  /** The person gave up the ride: the points go with them, to ask again (plan CP-12). */
  onCancelled: (trip: RideDraft | undefined) => void;
  /** The ride left this state: somebody got in, or it was cancelled. */
  onChanged: (status: string) => void;
}

/** State "a caminho" of the ride screen (plan CP-07): who comes, in which car and the code to say. Mount it with the leg as key. */
export default function RideArrivingStep({ leg, map, addressFlags, canCancel, onCancelled, onChanged }: Props) {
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
      <RideHelpButton leg={leg} />
    </div>
      <RideEmergencyButton leg={leg} simulation={trip?.simulation} /></div>
  </section>;
}
