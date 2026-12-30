import { useEffect, useRef, useState } from 'react';
import { historico as t } from '../../../copy/corrida/fim';
import { formatCents } from '../../../lib/money';
import type { RideDashboard, RideLeg } from '../../../services/rides';
import { formatDateTime } from '../../cliente/format';
import Button from '../../ui/Button';
import '../journey.css';

const PAGE = 20;

const newest = (a: RideLeg, b: RideLeg) => (b.pickup_at ?? '').localeCompare(a.pickup_at ?? '');

function Line({ leg }: { leg: RideLeg }) {
  return <p className="rounded-xl border border-gray-200 bg-white p-3">{leg.pickup_at && <>{formatDateTime(leg.pickup_at)}<br /></>}<strong>{leg.origin} → {leg.destination}</strong></p>;
}

/** The scheduled and the cancelled ones, in place (O35). Only a scheduled one has more to do, on its full page. */
function Others({ legs, scheduled, onFull, onBack }: { legs: RideLeg[]; scheduled: RideLeg[]; onFull: () => void; onBack: () => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, []);
  const [shown, setShown] = useState(PAGE);
  return <>
    <h2 tabIndex={-1} ref={title} className="journey-heading">{t.marcadas}</h2>
    {scheduled.length === 0 ? <p>{t.semMarcadas}</p> : <>
      <ul className="space-y-2">{scheduled.map(leg => <li key={leg.id}><Line leg={leg} /></li>)}</ul>
      <Button type="button" variant="simpleSecondary" onClick={onFull}>{t.mudarMarcadas}</Button>
    </>}
    <h2 className="text-xl font-semibold">{t.canceladas}</h2>
    {legs.length === 0 ? <p>{t.semCanceladas}</p> : <ul className="space-y-2">{legs.slice(0, shown).map(leg => <li key={leg.id}><Line leg={leg} /></li>)}</ul>}
    {legs.length > shown && <Button type="button" variant="simpleSecondary" onClick={() => setShown(shown + PAGE)}>{t.maisViagens}</Button>}
    <Button type="button" variant="simpleSecondary" onClick={onBack}>{t.voltarViagens}</Button>
  </>;
}

/** "Suas viagens" (plan CP-11): one line for each finished trip, and one tap opens its receipt. */
export default function RideHistory({ rides, onOpen, onOthers, onBack }: {
  rides: RideDashboard['rides'];
  onOpen: (leg: string) => void;
  /** The full page: changing or giving up a scheduled ride. */
  onOthers: () => void;
  onBack: () => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const [shown, setShown] = useState(PAGE);
  const [others, setOthers] = useState(false);
  useEffect(() => { if (!others) title.current?.focus(); }, [others]);
  // A driver sees here only the trips they took as a passenger or paid for
  const mine = rides.filter(ride => ride.in_my_journeys).flatMap(ride => ride.legs).sort(newest);
  const trips = mine.filter(leg => leg.status === 'completed');
  if (others) return <section aria-label={t.outras} className="journey is-simple mx-auto max-w-xl px-4 py-8">
    <div className="space-y-4">
      <Others legs={mine.filter(leg => leg.status === 'cancelled')} scheduled={mine.filter(leg => !['completed', 'cancelled'].includes(leg.status)).reverse()}
        onFull={onOthers} onBack={() => setOthers(false)} />
    </div>
  </section>;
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
      <Button type="button" variant="simpleSecondary" onClick={() => setOthers(true)}>{t.outras}</Button>
    </div>
  </section>;
}
