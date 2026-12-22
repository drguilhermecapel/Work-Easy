import { lazy, Suspense, useState } from 'react';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import Select from '../../components/ui/Select';
import { simpleScope } from '../../components/ui/simpleScope';
import { motorista as t } from '../../copy/corrida/motorista';
import { applyDriver, setDriverOnline } from '../../services/rides';
import { DRIVER_VEHICLES, type Vehicle } from '../mobilidade/driverLabels';
import type { ConsoleActions } from '../mobilidade/useDriverConsole';

const DriverOnline = lazy(() => import('../../components/mobility/DriverOnline'));
const DriverDossier = lazy(() => import('./driverPanels').then(m => ({ default: m.DriverDossier })));
const DriverShifts = lazy(() => import('./driverPanels').then(m => ({ default: m.DriverShifts })));

const vehicles = Object.entries(DRIVER_VEHICLES).map(([value, label]) => ({ value, label }));

/** State "cadastro": what is missing to drive. The registration in steps comes in DM-11. */
export function DriveSignup({ dashboard, busy, run, reload }: ConsoleActions) {
  const [vehicle, setVehicle] = useState<Vehicle>('compact');
  const [open, setOpen] = useState(false);
  const status = dashboard.driver?.status;
  if (!status || status === 'rejected') return <>
    <p>{status ? t.cadastro.recusado : t.cadastro.comecar}</p>
    <Select label={t.cadastro.veiculo} options={vehicles} value={vehicle} onChange={value => setVehicle(value as Vehicle)} />
    <Button variant="simple" disabled={busy} onClick={() => void run(`apply:${vehicle}`, () => applyDriver(vehicle))}>{t.cadastro.enviar}</Button>
  </>;
  return <>
    <p>{status === 'pending' ? t.cadastro.analise : t.cadastro.vencido}</p>
    {dashboard.simulation ? <Button variant="simple" disabled={busy} onClick={reload}>{t.cadastro.atualizar}</Button>
      : open ? <div className={simpleScope}><Suspense fallback={<Loading />}><DriverDossier onChanged={reload} /></Suspense></div>
      : <Button variant="simple" onClick={() => setOpen(true)}>{t.cadastro.documentos}</Button>}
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
