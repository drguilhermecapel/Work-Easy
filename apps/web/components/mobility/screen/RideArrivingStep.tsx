import { lazy, Suspense, useEffect, useEffectEvent, useRef, useState } from 'react';
import { CarFront, Compass } from 'lucide-react';
import { caminho as t } from '../../../copy/corrida/caminho';
import { currentMarket } from '../../../lib/market';
import { useAsync } from '../../../lib/useAsync';
import { useLiveReload } from '../../../lib/useLiveReload';
import { RIDE_FALLBACK_MS, RIDE_SAFETY_MS, useRideChannel } from '../../../lib/useRideLive';
import { rideSearchView } from '../../../services/rideSearch';
import { rideTripView } from '../../../services/rideTrip';
import Button from '../../ui/Button';
import RideBoardingCode from './RideBoardingCode';
import RideChat from './RideChat';
import RideDriverCard from './RideDriverCard';
import RideNoticeChoice from './RideNoticeChoice';
import RidePrivacyNote from './RidePrivacyNote';
import '../journey.css';

const RideCityMap = lazy(() => import('../RideCityMap'));
const clock = (at: string) => new Intl.DateTimeFormat(currentMarket().locale, { hour: '2-digit', minute: '2-digit', timeZone: currentMarket().timeZone }).format(new Date(at));

interface Props {
  userId: string;
  leg: string;
  /** The ride left this state: somebody got in, or it was cancelled. */
  onChanged: (status: string) => void;
  /** The full page of the ride: help, safety and cancelling. */
  onDetails: () => void;
}

/** State "a caminho" of the ride screen (plan CP-07): who comes, in which car and the code to say. Mount it with the leg as key. */
export default function RideArrivingStep({ userId, leg, onChanged, onDetails }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const view = useAsync(() => rideTripView(leg), leg);
  const points = useAsync(() => rideSearchView(leg), leg);
  const trip = view.data;
  const origin = points.data?.trip?.origin;
  const status = trip?.status;
  const here = !!trip?.arrived_at;

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView?.({ block: 'start' });
  }, []);
  // A new read drops the answer of the one before, so the next one waits for it
  const missed = useRef(false);
  const read = () => { if (view.loading) missed.current = true; else view.reload(); };
  useEffect(() => {
    if (view.loading || !missed.current) return;
    missed.current = false;
    view.reload();
  }, [view]);
  // Each change of the ride arrives by its channel; without it, a read every 5 seconds
  const live = useRideChannel(trip?.topic, event => { if (event.kind === 'state') read(); });
  // What changed between the last read and the channel being ready
  const joined = useEffectEvent(read);
  useEffect(() => { if (live) joined(); }, [live]);
  const every = live ? RIDE_SAFETY_MS : RIDE_FALLBACK_MS;
  useLiveReload(['rides'], read, { userId, intervalMs: every, fallbackMs: every });
  const changed = useRef(onChanged);
  useEffect(() => { changed.current = onChanged; });
  useEffect(() => { if (status && !['accepted', 'arriving'].includes(status)) changed.current(status); }, [status, view.data]);

  return <section aria-label={t.regiao} className="journey is-simple">
    <div className="journey-map">
      {mapOpen && origin ? <Suspense fallback={<p role="status" className="m-auto">{t.abrindoMapa}</p>}>
        <RideCityMap points={[{ ...origin, marker: 'A' }]} label={t.mapa} />
      </Suspense> : <div className="journey-cover">
        <div className="journey-pin" aria-hidden="true"><CarFront size={26} /></div>
        {origin && <Button type="button" variant="simpleSecondary" className="z-10" onClick={() => setMapOpen(true)}><Compass size={20} aria-hidden="true" /> {t.verMapa}</Button>}
      </div>}
    </div>
    <div className="journey-sheet"><div className="space-y-3">
      <h2 tabIndex={-1} ref={title} className="journey-heading scroll-mt-20">{here ? t.chegou : status === 'arriving' ? t.titulo : t.confirmado}</h2>
      <p role="status">{here ? t.vaAoEmbarque : trip?.eta ? t.previsao(clock(trip.eta)) : t.avisa}</p>
      {!trip && view.error && <p role="alert">{t.semLeitura}</p>}
      {trip?.driver ? <RideDriverCard leg={leg} driver={trip.driver} /> : trip && <p>{trip.simulation ? t.ensaio : t.semDados}</p>}
      <RideBoardingCode leg={leg} />
      {origin && <p>{t.embarque} <strong>{origin.label}</strong></p>}
      <RideChat leg={leg} />
      <RideNoticeChoice />
      <Button type="button" variant="simpleSecondary" onClick={onDetails}>{t.detalhes}</Button>
    </div><RidePrivacyNote withSearch /></div>
  </section>;
}
