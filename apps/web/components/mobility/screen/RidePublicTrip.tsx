import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { acompanhar as t } from '../../../copy/corrida/acompanhar';
import { coresDoCarro } from '../../../copy/corrida/cores';
import { usePolling } from '../../../lib/usePolling';
import { readPublicTrip, type PublicTrip } from '../../../services/rideShare';
import { formatTime } from '../../cliente/format';
import { simpleSecondaryButton } from '../../ui/classes';
import RideForecast from './RideForecast';
import RideTripMap from './RideTripMap';
import '../journey.css';

/** After this long without an answer, what was read before is no longer shown. */
const FRESH_MS = 120_000;

/** The trip of somebody, for whoever has the link, without an account (plan CP-09). Mount it with the token as key. */
export default function RidePublicTrip({ token }: { token: string }) {
  const [trip, setTrip] = useState<PublicTrip | null>(null);
  const [over, setOver] = useState(false);
  const [failing, setFailing] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const heard = useRef(0);
  const alive = useRef(true);
  const reading = useRef(false);
  const read = async () => {
    if (reading.current) return;
    reading.current = true;
    try {
      const answer = await readPublicTrip(token);
      if (!alive.current) return;
      heard.current = Date.now();
      setTrip(answer);
      setOver(!answer);
      setFailing(false);
    } catch {
      if (!alive.current) return;
      setFailing(true);
      if (Date.now() - heard.current > FRESH_MS) setTrip(null);
    } finally {
      reading.current = false;
    }
  };
  const first = useRef(read);
  useEffect(() => {
    alive.current = true;
    void first.current();
    return () => { alive.current = false; };
  }, []);
  usePolling(() => void read(), { enabled: !over });

  if (over) return <section className="journey is-simple mx-auto max-w-xl px-4 py-8"><div className="space-y-3">
    <h1 className="journey-heading">{t.fim}</h1>
    <p role="status">{t.fimMotivo}</p>
    <p>{t.fimAjuda}</p>
    <Link className={simpleSecondaryButton} to="/">{t.conhecer}</Link>
  </div></section>;
  if (!trip) return <section className="journey is-simple mx-auto max-w-xl px-4 py-8"><div className="space-y-3">
    <h1 className="journey-heading">{t.titulo}</h1>
    <p role="status">{failing ? t.semLeitura : t.carregando}</p>
  </div></section>;
  const { driver, position } = trip;
  const paint = driver?.color ? coresDoCarro[driver.color] : undefined;
  return <section className="journey is-simple">
    <RideTripMap open={mapOpen} onOpen={() => setMapOpen(true)} trip={null} point={position ? { lat: position.lat, lng: position.lng, label: t.regiao } : undefined}
      marker="•" label={t.regiao} action={t.verRegiao} zoom={13} />
    <div className="journey-sheet"><div className="space-y-3">
      <h1 className="journey-heading">{t.titulo}</h1>
      <p role="status">{trip.forecast ? <RideForecast at={trip.forecast} skew={trip.skew} text={t.chega} /> : t.emViagem}</p>
      {failing && <p role="alert">{t.semLeitura}</p>}
      {driver ? <section aria-label={t.motorista} className="space-y-1 rounded-xl border border-gray-200 bg-white p-3">
        <h2 className="text-lg font-bold break-words">{driver.name}</h2>
        <p>{driver.model}{paint && <> · <strong>{paint}</strong></>}</p>
        <p>{t.placa} <strong className="journey-big">{driver.plate}</strong></p>
      </section> : trip.simulation && <p>{t.ensaio}</p>}
      <p>{position ? t.regiaoUso : t.semPosicao}</p>
      <p>{t.ate(formatTime(new Date(trip.expires_at)))} {t.sozinha}</p>
    </div></div>
  </section>;
}
