import { useEffect, useRef, useState } from 'react';
import { historico as t } from '../../../copy/corrida/fim';
import { formatCents } from '../../../lib/money';
import type { RideDashboard } from '../../../services/rides';
import { formatDateTime } from '../../cliente/format';
import Button from '../../ui/Button';
import '../journey.css';

const PAGE = 20;

/** "Suas viagens" (plan CP-11): one line for each finished trip, and one tap opens its receipt. */
export default function RideHistory({ rides, onOpen, onOthers, onBack }: {
  rides: RideDashboard['rides'];
  onOpen: (leg: string) => void;
  /** Scheduled and cancelled rides stay on the full page. */
  onOthers: () => void;
  onBack: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, []);
  const [shown, setShown] = useState(PAGE);
  // A driver sees here only the trips they took as a passenger or paid for
  const trips = rides.filter(ride => ride.in_my_journeys).flatMap(ride => ride.legs)
    .filter(leg => leg.status === 'completed')
    .sort((a, b) => (b.pickup_at ?? '').localeCompare(a.pickup_at ?? ''));
  return <section aria-label={t.titulo} className="journey is-simple mx-auto max-w-xl px-4 py-8">
    <div className="space-y-4">
      <h2 tabIndex={-1} ref={title} className="journey-heading">{t.titulo}</h2>
      {trips.length === 0 ? <p>{t.vazio}</p> : <ul className="space-y-2">
        {trips.slice(0, shown).map(leg => <li key={leg.id}>
          <Button type="button" variant="simpleSecondary" onClick={() => onOpen(leg.id)}>
            <span className="flex w-full items-center justify-between gap-3 text-left font-normal">
              <span className="min-w-0">{leg.pickup_at && formatDateTime(leg.pickup_at)}<br /><strong>{leg.origin} → {leg.destination}</strong></span>
              {leg.fare_cents !== null && <span className="shrink-0">{formatCents(leg.fare_cents)}</span>}
            </span>
          </Button>
        </li>)}
      </ul>}
      {trips.length > shown && <Button type="button" variant="simpleSecondary" onClick={() => setShown(shown + PAGE)}>{t.maisViagens}</Button>}
      <Button type="button" variant="simpleSecondary" onClick={onBack}>{t.voltar}</Button>
      <Button type="button" variant="simpleSecondary" onClick={onOthers}>{t.outras}</Button>
    </div>
  </section>;
}
