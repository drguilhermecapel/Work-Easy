import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import Button from '../../components/ui/Button';
import { motorista } from '../../copy/corrida/motorista';
import { formatCents } from '../../lib/money';
import { ringOffer } from '../../platform/offerSound';
import { acceptNow, decideOffer, offerSeen } from '../../services/driverJourney';
import { acceptRideOffer, declineRideOffer } from '../../services/rides';
import type { ConsoleActions } from '../mobilidade/useDriverConsole';
import type { Offer } from './driveState';
import { km, when } from './format';

const OfferAssistance = lazy(() => import('./ridePanels').then(m => ({ default: m.OfferAssistance })));

const t = motorista.oferta;

/**
 * State "oferta": how much, how far and how long to answer, ringing until the answer. Mount it with the offer as key.
 * `clock`: how far ahead of this phone the clock of the server is. `via`: what brought the driver here.
 */
export default function DriveOffer({ offer, busy, run, clock, via, onEnded }: Pick<ConsoleActions, 'busy' | 'run'> & {
  offer: Offer; clock: number; via: 'push' | 'app'; onEnded: () => void;
}) {
  const until = offer.expires_at ? Date.parse(offer.expires_at) : null;
  const [left, setLeft] = useState(() => until && Math.max(0, Math.ceil((until - Date.now() - clock) / 1000)));
  const [answered, setAnswered] = useState(false);
  const ended = useRef(onEnded);
  useEffect(() => { ended.current = onEnded; });
  useEffect(() => {
    if (!until) return;
    const timer = window.setInterval(() => {
      const next = Math.ceil((until - Date.now() - clock) / 1000);
      setLeft(Math.max(0, next));
      if (next <= 0) ended.current();
    }, 500);
    return () => window.clearInterval(timer);
  }, [until, clock]);

  const { leg_id: leg, expires_at: expires } = offer;
  const over = left === 0;
  const quiet = over || answered;
  useEffect(() => quiet ? undefined : ringOffer(), [quiet]);
  // The first way counts; the address loses its mark as soon as the offer shows
  const [came] = useState(via);
  useEffect(() => offerSeen(leg, came), [leg, came]);

  const answer: ConsoleActions['run'] = (intent, action) => { setAnswered(true); return run(intent, action); };
  const accept = () => void answer('accept:' + leg, key => expires ? acceptNow(leg, key, expires) : acceptRideOffer(leg, key));
  const decline = () => void answer('decline:' + leg, key => expires ? decideOffer(leg, key, expires, false) : declineRideOffer(leg, key));
  return <>
    <div className="flex items-end justify-between gap-3">
      {offer.driver_cents != null && <p>{t.voceRecebe} <strong className="block text-3xl">{formatCents(offer.driver_cents)}</strong></p>}
      {left != null && <p role="timer" aria-label={t.tempo} className="rounded-xl bg-gray-100 px-3 py-2 text-2xl font-bold">{t.segundos(left)}</p>}
    </div>
    {offer.scheduled && offer.pickup_at && <p className="font-semibold">{t.marcada(when(offer.pickup_at))}</p>}
    {offer.approach_minutes != null && <p>{t.buscar(offer.approach_minutes, offer.approach_meters == null ? null : km(offer.approach_meters))}</p>}
    {offer.trip_meters != null && <p>{t.viagem(km(offer.trip_meters), offer.trip_minutes ?? null)}</p>}
    <p>{t.de} <strong>{offer.origin}</strong></p>
    {offer.destination != null ? <p>{t.para} <strong>{offer.destination}</strong></p> : <p>{t.semDetalhe}</p>}
    <Suspense fallback={null}><OfferAssistance leg={leg} /></Suspense>
    {/* At the bottom, where the thumb of who holds the phone reaches */}
    <div className="mt-auto space-y-3">
      <Button variant="simple" disabled={busy || over} onClick={accept}>{t.aceitar}</Button>
      <Button variant="simpleSecondary" disabled={busy || over} onClick={decline}>{t.recusar}</Button>
    </div>
  </>;
}
