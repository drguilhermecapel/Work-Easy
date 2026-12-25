import { Suspense } from 'react';
import { CarFront, Compass } from 'lucide-react';
import { caminho as t } from '../../../copy/corrida/caminho';
import { lazyPiece } from '../../../lib/lazyPiece';
import { useNow } from '../../../lib/useNow';
import type { RideTrip } from '../../../services/rideTrip';
import Button from '../../ui/Button';

// The biggest file of the ride: without it the driver, the plate and the code stay on the screen
const RideCityMap = lazyPiece(() => import('../RideCityMap'));
/** From this age on, the screen says how old the position is. */
const OLD_MS = 30_000;

/** Loading the map asks for a tap, once per visit: from the pickup to the destination it stays open (plan CP-08). */
export interface MapChoice { open: boolean; onOpen: () => void }

interface Props extends MapChoice {
  point?: { lat: number; lng: number; label?: string };
  marker: 'A' | 'B' | '•';
  label: string;
  /** What the button says before there is a car to show. */
  action: string;
  trip: RideTrip | null;
  zoom?: number;
}

function Age({ at, skew }: { at: string; skew: number }) {
  const age = useNow(5_000) + skew - Date.parse(at);
  return age < OLD_MS ? null : <p className="journey-age">{t.posicaoAntiga(Math.round(age / 10_000) * 10)}</p>;
}

/** The map of a ride under way: where it goes next, and the car when the server shows it. */
export default function RideTripMap({ open, onOpen, point, marker, label, action, trip, zoom }: Props) {
  const car = trip?.position;
  if (open && point) return <div className="journey-map">
    <Suspense fallback={<p role="status" className="m-auto">{t.abrindoMapa}</p>}>
      <RideCityMap points={[{ ...point, marker }]} label={car ? t.mapaComCarro : label} vehicle={car} zoom={zoom} />
    </Suspense>
    {car && <Age at={car.at} skew={trip.skew} />}
  </div>;
  return <div className="journey-map"><div className="journey-cover">
    <div className="journey-pin" aria-hidden="true"><CarFront size={26} /></div>
    {point && <Button type="button" variant="simpleSecondary" className="z-10" onClick={onOpen}><Compass size={20} aria-hidden="true" /> {car ? t.verCarro : action}</Button>}
  </div></div>;
}
