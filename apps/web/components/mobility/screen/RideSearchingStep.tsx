import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { CarFront, Compass } from 'lucide-react';
import { busca as t } from '../../../copy/corrida/busca';
import { trackStep } from '../../../lib/journey';
import type { RideDraft } from '../../../lib/rideDraft';
import { useAsync } from '../../../lib/useAsync';
import { useLiveReload } from '../../../lib/useLiveReload';
import { answerLost, requestRide } from '../../../services/rideRequest';
import { rideSearchView, stopRideSearch } from '../../../services/rideSearch';
import { consentToRide } from '../../../services/rides';
import Button from '../../ui/Button';
import RideNoticeChoice from './RideNoticeChoice';
import RideNotifyMe from './RideNotifyMe';
import RidePrivacyNote from './RidePrivacyNote';
import '../journey.css';

const RideCityMap = lazy(() => import('../RideCityMap'));
const ExternalRideApps = lazy(() => import('../ExternalRideApps'));

/** After this long the other ways out show; after the second one the search ends by itself (plan, decision 7). */
const WAYS_OUT_S = 90;
const LIMIT_S = 120;
const READ_MS = 5000;

interface Props {
  userId: string;
  leg: string;
  /** The server gave up looking. */
  noDriver: boolean;
  /** The search ended without a driver; the ways out stay on the screen. */
  ended: boolean;
  /** Other ride apps are open to this person. */
  external: boolean;
  /** A read of the ride is under way: the next one waits for it. */
  loading: boolean;
  /** Reads the ride again. */
  onReload: () => void;
  onEnded: () => void;
  /** Leaves for the price, with the same points; `cancelled` when the person gave up. */
  onLeave: (trip: RideDraft | undefined, cancelled: boolean) => void;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const shown = () => document.visibilityState !== 'hidden';

/**
 * State "procurando" of the ride screen (plan CP-06). Mount it with the leg as key. Every way of ending the search
 * goes through ride_search_stop, so a driver who accepts at the same moment keeps the ride.
 */
export default function RideSearchingStep({ userId, leg, noDriver, ended, external, loading, onReload, onEnded, onLeave }: Props) {
  const title = useRef<HTMLHeadingElement>(null);
  const stopKey = useRef('');
  const retryKey = useRef('');
  const running = useRef(false);
  const waiting = useRef(false);
  const [opened] = useState(() => Date.now());
  const [now, setNow] = useState(opened);
  const [busy, setBusy] = useState<'stop' | 'retry' | null>(null);
  const [asking, setAsking] = useState(false);
  const [apps, setApps] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [problem, setProblem] = useState('');
  const view = useAsync(() => rideSearchView(leg), leg);
  const search = view.data;
  const trip = search?.trip;
  const seconds = Math.max(0, Math.floor((now - (search?.startedAt ?? opened)) / 1000));
  const late = ended || noDriver || seconds >= WAYS_OUT_S;

  useEffect(() => {
    title.current?.focus({ preventScroll: true });
    title.current?.scrollIntoView?.({ block: 'start' });
  }, [ended]);

  useEffect(() => {
    if (ended) return;
    const tick = () => { if (shown()) setNow(Date.now()); };
    const timer = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [ended]);

  // A new read drops the answer of the one before: on a slow network, reading every 5 s would never get one.
  const read = () => {
    if (loading) waiting.current = true;
    else onReload();
  };
  useEffect(() => {
    if (loading || !waiting.current) return;
    waiting.current = false;
    onReload();
  }, [loading, onReload]);
  useLiveReload(['rides'], read, { userId, enabled: !ended, intervalMs: READ_MS, fallbackMs: READ_MS });

  /** True when the search is over; false when a driver has the ride, and the screen follows it. */
  const stop = async () => {
    if (ended) return true;
    stopKey.current ||= crypto.randomUUID();
    if (await stopRideSearch(leg, stopKey.current) === 'cancelled') return true;
    onReload();
    return false;
  };
  const run = async (kind: 'stop' | 'retry', action: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(kind);
    setProblem('');
    try {
      await action();
    } catch {
      setProblem(t.falhou);
    } finally {
      running.current = false;
      setBusy(null);
    }
  };
  // Whoever ended it: this screen or the server (plan DM-03)
  useEffect(() => { if (ended) trackStep('corrida', 'sem_motorista', 'done', { hasAccount: true, uiVersion: 'nova' }); }, [ended]);
  const end = async () => {
    if (ended) return true;
    if (!await stop()) return false;
    onEnded();
    return true;
  };
  const leave = (cancelled: boolean) => onLeave(trip ? {
    origin: { ...trip.origin, context: '' }, destination: { ...trip.destination, context: '' },
    text: { origin: '', destination: '' }, active: 'destination', instruction: '',
  } : undefined, cancelled);

  // The end of the search, tried again every 10 s if the network fails; never from a hidden tab.
  const due = ended || !(noDriver || seconds >= LIMIT_S) ? 0 : 1 + Math.floor(seconds / 10);
  const finish = useRef<() => void>(() => undefined);
  useEffect(() => { finish.current = () => void run('stop', async () => { await end(); }); });
  useEffect(() => { if (due && shown()) finish.current(); }, [due]);

  const cancel = () => run('stop', async () => {
    if (!await stop()) return;
    trackStep('corrida', 'busca_cancelada', 'done', { hasAccount: true, uiVersion: 'nova' });
    leave(true);
  });
  const otherApp = () => run('stop', async () => { if (await end()) setApps(true); });
  const retry = () => run('retry', async () => {
    if (!await end()) return;
    if (!search || !trip || !search.option) return leave(false);
    retryKey.current ||= crypto.randomUUID();
    try {
      const answer = await requestRide({ key: retryKey.current, ...trip, option: search.option, expectedCents: search.fare_cents, agreed: false });
      if (answer.status === 'requested') return onReload();
      // A higher price needs its own tap: the price screen shows it.
      if (answer.status === 'price_changed') void consentToRide(answer.quote_id, false).catch(() => undefined);
    } catch (error) {
      if (answerLost(error)) return setProblem(t.semResposta);
    }
    leave(false);
  });

  return <section aria-label={t.regiao} className="journey is-simple">
    <div className="journey-map">
      {mapOpen && trip ? <Suspense fallback={<p role="status" className="m-auto">{t.abrindoMapa}</p>}>
        <RideCityMap points={[{ ...trip.origin, marker: 'A' }]} label={t.mapa} />
      </Suspense> : <div className="journey-cover">
        <div className="journey-pin" aria-hidden="true"><CarFront size={26} /></div>
        {trip && <Button type="button" variant="simpleSecondary" className="z-10" onClick={() => setMapOpen(true)}><Compass size={20} aria-hidden="true" /> {t.verMapa}</Button>}
      </div>}
    </div>
    <div className="journey-sheet"><div className="space-y-3">
      <h2 tabIndex={-1} ref={title} className="journey-heading scroll-mt-20">{ended ? t.ninguem : t.titulo}</h2>
      {ended ? <p role="status">{t.encerrada}</p> : <>
        <p role="timer" aria-live="off">{t.ha} <strong>{clock(seconds)}</strong></p>
        <p role="status">{late ? t.demora : t.avisa}</p>
      </>}
      {trip && <p>{t.embarque} <strong>{trip.origin.label}</strong><br />{t.destino} <strong>{trip.destination.label}</strong></p>}
      {problem && <p role="alert">{problem}</p>}
      {!ended && (asking ? <div role="group" aria-label={t.certeza} className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
        <p><strong>{t.certeza}</strong> {t.semCusto}</p>
        <Button type="button" variant="simple" autoFocus disabled={!!busy} onClick={() => void cancel()}>{busy === 'stop' ? t.cancelando : t.simCancelar}</Button>
        <Button type="button" variant="simpleSecondary" disabled={!!busy} onClick={() => setAsking(false)}>{t.continuar}</Button>
      </div> : <Button type="button" variant="simpleSecondary" disabled={!!busy} onClick={() => setAsking(true)}>{t.cancelar}</Button>)}
      {!late && !asking && <RideNoticeChoice />}
      {late && !asking && <>
        <Button type="button" variant="simple" disabled={!!busy} onClick={() => void retry()}>{busy === 'retry' ? t.pedindo : t.deNovo}</Button>
        {external && trip && !apps && <Button type="button" variant="simpleSecondary" disabled={!!busy} onClick={() => void otherApp()}>{t.outroApp}</Button>}
        {ended && apps && trip && <Suspense fallback={null}><ExternalRideApps level={3} routeId={leg} points={{
          origin: { latitude: trip.origin.lat, longitude: trip.origin.lng, label: trip.origin.label },
          destination: { latitude: trip.destination.lat, longitude: trip.destination.lng, label: trip.destination.label },
        }} /></Suspense>}
        <RideNotifyMe guest={false} />
      </>}
      {ended && <Button type="button" variant="simpleSecondary" disabled={!!busy} onClick={() => leave(false)}>{t.trocar}</Button>}
    </div><RidePrivacyNote withSearch /></div>
  </section>;
}
