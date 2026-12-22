import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import Button from '../../components/ui/Button';
import { motorista } from '../../copy/corrida/motorista';
import { formatCents } from '../../lib/money';
import { acceptNow, decideOffer } from '../../services/driverJourney';
import { acceptRideOffer, declineRideOffer } from '../../services/rides';
import type { ConsoleActions } from '../mobilidade/useDriverConsole';
import type { Offer } from './driveState';
import { km, when } from './format';

const OfferAssistance = lazy(() => import('./ridePanels').then(m => ({ default: m.OfferAssistance })));

const t = motorista.oferta;

/** State "oferta": how much, how far and how long to answer. Mount it with the offer as key. */
export default function DriveOffer({ offer, busy, run, onEnded }: Pick<ConsoleActions, 'busy' | 'run'> & { offer: Offer; onEnded: () => void }) {
  const until = offer.expires_at ? Date.parse(offer.expires_at) : null;
  const [left, setLeft] = useState(() => until && Math.max(0, Math.ceil((until - Date.now()) / 1000)));
  const ended = useRef(onEnded);
  useEffect(() => { ended.current = onEnded; });
  useEffect(() => {
    if (!until) return;
    const timer = window.setInterval(() => {
      const next = Math.ceil((until - Date.now()) / 1000);
      setLeft(Math.max(0, next));
      if (next <= 0) ended.current();
    }, 500);
    return () => window.clearInterval(timer);
  }, [until]);

  const { leg_id: leg, expires_at: expires } = offer;
  const accept = () => void run('accept:' + leg, key => expires ? acceptNow(leg, key, expires) : acceptRideOffer(leg, key));
  const decline = () => void run('decline:' + leg, key => expires ? decideOffer(leg, key, expires, false) : declineRideOffer(leg, key));
  const over = left === 0;
  return <>
    <div className="flex items-end justify-between gap-3">
      <p>{t.voceRecebe} <strong className="block text-3xl">{formatCents(offer.driver_cents)}</strong></p>
      {left != null && <p role="timer" aria-label={t.tempo} className="rounded-xl bg-gray-100 px-3 py-2 text-2xl font-bold">{t.segundos(left)}</p>}
    </div>
    {offer.scheduled && offer.pickup_at && <p className="font-semibold">{t.marcada(when(offer.pickup_at))}</p>}
    {offer.approach_minutes != null && <p>{t.buscar(offer.approach_minutes, offer.approach_meters == null ? null : km(offer.approach_meters))}</p>}
    {offer.trip_meters != null && <p>{t.viagem(km(offer.trip_meters), offer.trip_minutes ?? null)}</p>}
    <p>{t.de} <strong>{offer.origin}</strong></p>
    <p>{t.para} <strong>{offer.destination}</strong></p>
    <Suspense fallback={null}><OfferAssistance leg={leg} /></Suspense>
    <Button variant="simple" disabled={busy || over} onClick={accept}>{t.aceitar}</Button>
    <Button variant="simpleSecondary" disabled={busy || over} onClick={decline}>{t.recusar}</Button>
  </>;
}
