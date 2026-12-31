import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import RideLoading from '../../components/mobility/screen/RideLoading';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import { simpleScope } from '../../components/ui/simpleScope';
import { useAuth } from '../../contexts/AuthContext';
import { ganhos } from '../../copy/corrida/ganhos';
import { motorista as t } from '../../copy/corrida/motorista';
import { todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { useFocusTrap } from '../../lib/useFocusTrap';
import { usePolling } from '../../lib/usePolling';
import { readNavigation } from '../../services/driverJourney';
import { useDriverConsole, type ConsoleActions } from '../mobilidade/useDriverConsole';
import { DriveSignup, DriveWaiting } from './DriveHome';
import DriveOffer from './DriveOffer';
import { DriverClosed } from './DriverDoor';
import DriveTrip from './DriveTrip';
import { currentLeg, driverLegs, driveView, type DriveState } from './driveState';
import MoreOptions from './MoreOptions';
import Notice from './Notice';
import TripSummary from './TripSummary';

const Earnings = lazy(() => import('./Earnings'));
const DriverWaitlist = lazy(() => import('../mobilidade/DriverWaitlist'));
const DriverPresenceKeeper = lazy(() => import('../../components/mobility/DriverPresenceKeeper'));
const Restrictions = lazy(() => import('./ridePanels').then(m => ({ default: m.Restrictions })));

/** The panel while the driver waits or drives: the inbox rings first, this is the safety net. */
const PANEL_MS = 10_000;
/** The point of the ride, and whether the car is near it. */
const POINT_MS = 5_000;

const nothing = () => undefined;

const TITLES: Record<DriveState, string> = {
  cadastro: t.cadastro.titulo, offline: t.offline.titulo, online: t.online.titulo, oferta: t.oferta.titulo,
  a_caminho: t.caminho.titulo, no_local: t.local.titulo, em_viagem: t.viagem.titulo, resumo: t.resumo.titulo,
};

const column = 'mx-auto w-full max-w-xl px-4 py-6';
const page = column + ' space-y-4 text-base text-gray-900';

function Drive({ userId }: { userId: string }) {
  const panel = useDriverConsole(userId, { steady: true, refreshMs: PANEL_MS });
  const { data: dashboard, busy, run, reload } = panel;
  const [phoneNow, setNow] = useState(() => Date.now());
  const tick = useCallback(() => setNow(Date.now()), []);
  // The phone may be minutes off: the deadlines are of the server, so its clock decides
  const clock = dashboard?.clock_ms ?? 0;
  const now = phoneNow + clock;
  const active = dashboard?.enabled ? currentLeg(dashboard, userId, now) : undefined;
  // Read again with each new panel, so that an action shows at once
  const point = useAsync(() => active ? readNavigation(active.id) : Promise.resolve(null), active ? `${active.id}:${active.status}` : '');
  const reloadPoint = point.reload;
  useEffect(() => { if (dashboard) reloadPoint(); }, [dashboard, reloadPoint]);
  usePolling(() => { tick(); if (active && !point.loading) reloadPoint(); }, { intervalMs: POINT_MS, slowIntervalMs: POINT_MS });

  // The ride of this screen, until its summary or its notice is closed
  const [followed, setFollowed] = useState('');
  const [stopped, setStopped] = useState('');
  const [arrivedAt, setArrivedAt] = useState('');
  // Where a tap on a notice leads (platform/driverPush.ts)
  const [params, setParams] = useSearchParams();
  const tapped = params.get('oferta') ?? '';
  const news = params.get('corrida') ?? '';
  const [opened, setOpened] = useState('');
  if (news !== opened) {
    setOpened(news);
    if (news) setFollowed(news);
  } else if (active && active.id !== followed) setFollowed(active.id);
  // The panel on the screen at the tap: only a later one can say that the offer is over
  const [tap, setTap] = useState({ offer: tapped, before: dashboard });
  if (tap.offer !== tapped) setTap({ offer: tapped, before: dashboard });
  const nav = point.data && point.data.phase !== 'scheduled' ? point.data : null;
  const view = dashboard?.enabled ? driveView({ dashboard, userId, now, today: todayInSaoPaulo(), arrived: nav?.arrived || (!!active && arrivedAt === active.id), followed }) : null;

  const offer = view?.offer;
  const answeredTap = !!(news || (tapped && (offer || active)));
  useEffect(() => { if (answeredTap) setParams({}, { replace: true }); }, [answeredTap, setParams]);
  // Before the focus of a new state, which goes to the title. An offer has no way to close: it is answered or it ends
  const dialog = useFocusTrap<HTMLDivElement>(!!offer, nothing);

  const title = useRef<HTMLHeadingElement>(null);
  const waiting = view?.state === 'online' || view?.state === 'offline';
  // The earnings have an address, so that the back button of the phone leaves them. An offer or a ride closes them
  const wantsEarnings = params.get('ver') === 'ganhos';
  const earnings = wantsEarnings && waiting;
  const busyNow = wantsEarnings && !!view && !waiting && view.state !== 'resumo';
  useEffect(() => { if (busyNow) setParams({}, { replace: true }); }, [busyNow, setParams]);
  const openEarnings = () => { setFollowed(''); setParams({ ver: 'ganhos' }); };
  const state = earnings ? 'ganhos' : view?.state;
  const shown = useRef<typeof state>(undefined);
  useEffect(() => {
    // A new state is announced and starts at the top; the first one leaves the focus where it is
    if (shown.current && state && shown.current !== state) {
      title.current?.focus({ preventScroll: true });
      title.current?.scrollIntoView?.({ block: 'start' });
    }
    shown.current = state;
  }, [state]);

  const alert = <>
    {panel.offline && <p role="status" className="rounded-xl bg-amber-50 p-3 text-amber-950">{t.semInternet}</p>}
    {!panel.offline && <ErrorAlert error={panel.loadError ?? panel.error} />}
  </>;
  if (!dashboard) return <div className={page}>
    <h1 className="text-2xl font-bold">{t.titulo}</h1>
    <RideLoading label={t.carregando} failed={!!panel.loadError} onRetry={reload} />
  </div>;
  if (!view) return <div className={page}>
    <h1 className="text-2xl font-bold">{t.titulo}</h1>
    {/* Who already drives waits for the rides to come back; anyone else can wait for the opening, while the list takes names */}
    {dashboard.driver ? <>
      <p role="status">{t.desligado}</p>
      <Button variant="simple" disabled={panel.refreshDisabled} onClick={reload}>{t.tentar}</Button>
    </> : <div className={`space-y-4 ${simpleScope}`}>
      <Suspense fallback={<Loading lines={2} />}><DriverWaitlist closed={<DriverClosed />} /></Suspense>
    </div>}
  </div>;

  const track: ConsoleActions['run'] = (intent, action) => run(intent, async key => {
    // Noted before the answer, which may be lost on the road: a cancellation of the driver is never told as the passenger's
    if (active && intent === `${active.id}:cancelled`) setStopped(active.id);
    const answer = await action(key);
    // The code can be typed even when the next reading of the point fails
    if (active && intent === `${active.id}:at-pickup`) setArrivedAt(active.id);
    return answer;
  });
  const actions: ConsoleActions = { dashboard, userId, busy, run: track, reload };
  const { leg, later } = view;
  const last = !active && followed ? driverLegs(dashboard, userId).find(item => item.id === followed)?.status : undefined;
  const told = last === 'cancelled' && stopped !== followed ? t.passageiroCancelou : last === 'unknown' ? t.emAnalise : '';
  const driving = view.state === 'a_caminho' || view.state === 'no_local' || view.state === 'em_viagem' ? view.state : null;
  return <div ref={dialog} {...(offer ? { role: 'dialog', 'aria-modal': true, 'aria-labelledby': 'motorista-titulo' } : {})}
    className={offer ? 'fixed inset-0 z-50 overflow-y-auto bg-white pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-base text-gray-900' : ''}>
  <div className={offer ? `${column} flex min-h-full flex-col gap-4` : page}>
    <h1 ref={title} id="motorista-titulo" tabIndex={-1} className="scroll-mt-20 text-2xl font-bold focus:outline-hidden">{earnings ? ganhos.titulo : leg?.status === 'accepted' ? t.caminho.confirmada : TITLES[view.state]}</h1>
    {dashboard.simulation && <p>{t.teste}</p>}
    {told && <Notice key={told} className="rounded-xl bg-amber-50 p-3 text-amber-950">{told}</Notice>}
    {waiting && tapped && tap.offer === tapped && tap.before !== dashboard && <p role="status" className="rounded-xl bg-gray-100 p-3">{t.oferta.encerrada}</p>}
    {alert}
    {!waiting && dashboard.driver?.status === 'approved' && !dashboard.simulation && <Suspense fallback={null}>
      <DriverPresenceKeeper userId={userId} onChange={reload} />
    </Suspense>}
    {state === 'cadastro' && <DriveSignup {...actions} />}
    {earnings && <Suspense fallback={<Loading label={ganhos.carregando} lines={3} />}>
      <Earnings legs={driverLegs(dashboard, userId)} onBack={() => setParams({}, { replace: true })} />
    </Suspense>}
    {waiting && !earnings && !!dashboard.driver?.restrictions?.length && <section aria-labelledby="motorista-restricao" className={`space-y-3 rounded-xl bg-amber-50 p-3 text-amber-950 ${simpleScope}`}>
      <h2 id="motorista-restricao" className="font-bold">{t.restricao.titulo}</h2>
      {dashboard.driver.restrictions.some(r => r.state !== 'lifted' && Date.parse(r.until) > now) && <p>{t.restricao.texto}</p>}
      <Suspense fallback={<Loading lines={2} />}><Restrictions list={dashboard.driver.restrictions} refresh={reload} /></Suspense>
    </section>}
    {/* Stays under the earnings too: it keeps the driver online, and offers the way to be */}
    {waiting && <DriveWaiting {...actions} online={view.state === 'online'} />}
    {waiting && !earnings && <Button variant="simpleSecondary" onClick={openEarnings}>{ganhos.ver}</Button>}
    {offer && <DriveOffer key={offer.leg_id + offer.expires_at} offer={offer} busy={busy} run={track} clock={clock}
      via={offer.leg_id === tapped ? 'push' : 'app'} onEnded={() => { tick(); reload(); }} />}
    {driving && leg && (point.data === undefined && !point.error ? <Loading lines={2} />
      : <DriveTrip key={leg.id + leg.status} leg={leg} state={driving} nav={nav} busy={busy} run={track} />)}
    {state === 'resumo' && leg && <TripSummary leg={leg} online={!!dashboard.driver?.online}
      onClose={() => setFollowed('')} onEarnings={openEarnings} />}
    {!offer && <MoreOptions key={leg?.id ?? 'livre'} leg={driving ? leg : undefined} later={later} actions={actions} />}
  </div>
  </div>;
}

/** The driver's own screen (plan DM-04): one question and one main button per state. DriverArea decides who comes in. */
export default function DriveMode() {
  const { authUser } = useAuth();
  return authUser && <Drive key={authUser.id} userId={authUser.id} />;
}
