import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import RequireSession from '../../components/RequireSession';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import { useAuth } from '../../contexts/AuthContext';
import { motorista as t } from '../../copy/corrida/motorista';
import { formatCents } from '../../lib/money';
import { todayInSaoPaulo } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { useJourney } from '../../lib/useJourney';
import { usePolling } from '../../lib/usePolling';
import { readNavigation } from '../../services/driverJourney';
import { useDriverConsole, type ConsoleActions } from '../mobilidade/useDriverConsole';
import { DriveSignup, DriveWaiting } from './DriveHome';
import DriveOffer from './DriveOffer';
import DriveTrip from './DriveTrip';
import { currentLeg, driverLegs, driveView, type DriveState } from './driveState';
import MoreOptions from './MoreOptions';

const DriverPresenceKeeper = lazy(() => import('../../components/mobility/DriverPresenceKeeper'));

/** The panel while the driver waits or drives: the inbox rings first, this is the safety net. */
const PANEL_MS = 10_000;
/** The point of the ride, and whether the car is near it. */
const POINT_MS = 5_000;

const TITLES: Record<DriveState, string> = {
  cadastro: t.cadastro.titulo, offline: t.offline.titulo, online: t.online.titulo, oferta: t.oferta.titulo,
  a_caminho: t.caminho.titulo, no_local: t.local.titulo, em_viagem: t.viagem.titulo, resumo: t.resumo.titulo,
};

function Drive({ userId }: { userId: string }) {
  const panel = useDriverConsole(userId, { steady: true, refreshMs: PANEL_MS });
  const { data: dashboard, busy, run, reload } = panel;
  const [now, setNow] = useState(() => Date.now());
  const tick = useCallback(() => setNow(Date.now()), []);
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
  if (active && active.id !== followed) setFollowed(active.id);
  const nav = point.data && point.data.phase !== 'scheduled' ? point.data : null;
  const view = dashboard?.enabled ? driveView({ dashboard, userId, now, today: todayInSaoPaulo(), arrived: nav?.arrived || (!!active && arrivedAt === active.id), followed }) : null;

  const title = useRef<HTMLHeadingElement>(null);
  const state = view?.state;
  const shown = useRef<DriveState>(undefined);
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
  if (!dashboard) return <>
    <h1 className="text-2xl font-bold">{t.titulo}</h1>
    {alert}
    {panel.loadError ? <Button variant="simple" onClick={reload}>{t.tentar}</Button> : <Loading label={t.carregando} lines={2} />}
  </>;
  if (!view) return <>
    <h1 className="text-2xl font-bold">{t.titulo}</h1>
    <p role="status">{t.desligado}</p>
    <Button variant="simple" disabled={panel.refreshDisabled} onClick={reload}>{t.tentar}</Button>
  </>;

  const track: ConsoleActions['run'] = (intent, action) => run(intent, async key => {
    // Noted before the answer, which may be lost on the road: a cancellation of the driver is never told as the passenger's
    if (active && intent === `${active.id}:cancelled`) setStopped(active.id);
    const answer = await action(key);
    // The code can be typed even when the next reading of the point fails
    if (active && intent === `${active.id}:at-pickup`) setArrivedAt(active.id);
    return answer;
  });
  const actions: ConsoleActions = { dashboard, userId, busy, run: track, reload };
  const { leg, offer, later } = view;
  const last = !active && followed ? driverLegs(dashboard, userId).find(item => item.id === followed)?.status : undefined;
  const news = last === 'cancelled' && stopped !== followed ? t.passageiroCancelou : last === 'unknown' ? t.emAnalise : '';
  const waiting = state === 'online' || state === 'offline';
  const driving = state === 'a_caminho' || state === 'no_local' || state === 'em_viagem' ? state : null;
  return <>
    <h1 ref={title} tabIndex={-1} className="scroll-mt-20 text-2xl font-bold">{leg?.status === 'accepted' ? t.caminho.confirmada : TITLES[view.state]}</h1>
    {dashboard.simulation && <p>{t.teste}</p>}
    {news && <p role="status" className="rounded-xl bg-amber-50 p-3 text-amber-950">{news}</p>}
    {alert}
    {!waiting && dashboard.driver?.status === 'approved' && !dashboard.simulation && <Suspense fallback={null}>
      <DriverPresenceKeeper userId={userId} onChange={reload} />
    </Suspense>}
    {state === 'cadastro' && <DriveSignup {...actions} />}
    {waiting && <DriveWaiting {...actions} online={state === 'online'} />}
    {offer && <DriveOffer key={offer.leg_id + offer.expires_at} offer={offer} busy={busy} run={track} onEnded={() => { tick(); reload(); }} />}
    {driving && leg && (point.data === undefined && !point.error ? <Loading lines={2} />
      : <DriveTrip key={leg.id + leg.status} leg={leg} state={driving} nav={nav} busy={busy} run={track} />)}
    {state === 'resumo' && leg && <>
      {leg.driver_cents != null && <p>{t.resumo.voceRecebe} <strong className="block text-3xl">{formatCents(leg.driver_cents)}</strong></p>}
      <p>{leg.origin} → {leg.destination}</p>
      <Button variant="simple" onClick={() => setFollowed('')}>{dashboard.driver?.online ? t.resumo.continuar : t.resumo.concluir}</Button>
    </>}
    <MoreOptions key={leg?.id ?? 'livre'} leg={driving ? leg : undefined} later={later} actions={actions} />
  </>;
}

/**
 * The driver's own screen (plan DM-04), behind `ui_journeys.motorista`: one question and one main button per state. With
 * the switch off, or without a real account, the address opens the current panel.
 */
export default function DriveMode() {
  const { mode, authUser } = useAuth();
  const journey = useJourney('motorista');
  if (!journey.ready) return <div className="mx-auto max-w-xl px-4 py-8"><Loading label={t.carregando} lines={2} /></div>;
  if (mode === 'demo' || !journey.isNew) return <Navigate to="/corridas/motorista" replace />;
  return <RequireSession>
    <div className="mx-auto w-full max-w-xl space-y-4 px-4 py-6 text-base text-gray-900">
      {authUser && <Drive key={authUser.id} userId={authUser.id} />}
    </div>
  </RequireSession>;
}
