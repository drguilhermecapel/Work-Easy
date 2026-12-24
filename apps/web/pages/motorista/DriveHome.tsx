import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '../../components/ui/Button';
import { simpleButton } from '../../components/ui/classes';
import Loading from '../../components/ui/Loading';
import { simpleScope } from '../../components/ui/simpleScope';
import { motorista as t } from '../../copy/corrida/motorista';
import { setDriverOnline } from '../../services/rides';
import type { ConsoleActions } from '../mobilidade/useDriverConsole';

const DriverOnline = lazy(() => import('../../components/mobility/DriverOnline'));
const DriverShifts = lazy(() => import('./driverPanels').then(m => ({ default: m.DriverShifts })));

/** State "cadastro": what is missing to drive, and the way to the registration in steps (plan DM-11). */
export function DriveSignup({ dashboard }: ConsoleActions) {
  const status = dashboard.driver?.status;
  const [text, action] = !status ? [t.cadastro.comecar, t.cadastro.fazer] : status === 'rejected' ? [t.cadastro.recusado, t.cadastro.corrigir]
    : status === 'pending' ? [t.cadastro.analise, t.cadastro.ver] : [t.cadastro.vencido, t.cadastro.atualizar];
  return <>
    <p>{text}</p>
    <Link to="/motorista/cadastro" className={simpleButton}>{action}</Link>
  </>;
}

/** States "offline" and "online". On the phone the position leads; elsewhere, the time declared by the driver. */
export function DriveWaiting({ online, ...actions }: ConsoleActions & { online: boolean }) {
  const { dashboard, userId, busy, run, reload } = actions;
  const [choosing, setChoosing] = useState(false);
  if (!online && !dashboard.dispatch_enabled) return <>
    <p>{t.desligado}</p>
    <Button variant="simple" disabled={busy} onClick={reload}>{t.tentar}</Button>
  </>;
  const needsShift = !online && !dashboard.simulation && !dashboard.driver?.shifts?.length;
  const toggle = needsShift ? <div className="space-y-3">
    <p>{t.offline.semTurno}</p>
    {choosing ? <div className={simpleScope}><Suspense fallback={<Loading />}><DriverShifts dashboard={dashboard} run={run} busy={busy} /></Suspense></div>
      : <Button variant="simple" onClick={() => setChoosing(true)}>{t.offline.turno}</Button>}
  </div> : <Button variant={online ? 'simpleSecondary' : 'simple'} disabled={busy}
    onClick={() => void run(`online:${!online}`, () => setDriverOnline(!online))}>{online ? t.online.sair : t.offline.ficar}</Button>;
  return <>
    <p>{online ? t.online.ajuda : t.offline.ajuda}</p>
    {dashboard.simulation ? toggle : <Suspense fallback={<Loading />}><DriverOnline userId={userId} onChange={reload}>{toggle}</DriverOnline></Suspense>}
  </>;
}
