import { lazy, Suspense, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import { simpleScope } from '../../components/ui/simpleScope';
import { motorista } from '../../copy/corrida/motorista';
import { usePresence } from '../../platform/presenceStore';
import { releaseReservation } from '../../services/driverJourney';
import type { RideLeg } from '../../services/rides';
import type { ConsoleActions } from '../mobilidade/useDriverConsole';
import Notice from './Notice';
import { when } from './format';
import StopRide from './StopRide';

// The pieces of the full panel, each one loaded when it is opened
const RideSafety = lazy(() => import('./ridePanels').then(m => ({ default: m.RideSafety })));
const RideAmendmentPanel = lazy(() => import('./ridePanels').then(m => ({ default: m.RideAmendmentPanel })));
const RideSignal = lazy(() => import('./ridePanels').then(m => ({ default: m.RideSignal })));
const DriverShifts = lazy(() => import('./driverPanels').then(m => ({ default: m.DriverShifts })));
const DriverWorkspace = lazy(() => import('./driverPanels').then(m => ({ default: m.DriverWorkspace })));
const DriverDossier = lazy(() => import('./driverPanels').then(m => ({ default: m.DriverDossier })));
const DriverEconomics = lazy(() => import('./driverPanels').then(m => ({ default: m.DriverEconomics })));
const RideOrderPayments = lazy(() => import('./driverPanels').then(m => ({ default: m.RideOrderPayments })));

const t = motorista.mais;
const summary = 'flex min-h-12 cursor-pointer items-center justify-between gap-2 text-base font-semibold text-gray-700';
const arrow = <ChevronDown size={20} aria-hidden="true" />;

function Section({ title, children }: { title: string; children: ReactNode }) {
  const [opened, setOpened] = useState(false);
  return <details className="border-t border-gray-200" onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
    <summary className={summary}>{title} {arrow}</summary>
    {opened && <div className={`space-y-3 pb-4 ${simpleScope}`}><Suspense fallback={<Loading />}>{children}</Suspense></div>}
  </details>;
}

/** Everything that is not the action of now. During a ride, its help and its ways out come first. */
export default function MoreOptions({ leg, later, actions }: { leg?: RideLeg; later: RideLeg[]; actions: ConsoleActions }) {
  const { dashboard, busy, run, reload } = actions;
  const { driver } = dashboard;
  // A change of destination asked by the passenger waits for the driver: the block shows by itself. Until then it stays
  // with the other options, reading in silence.
  const { pushed } = usePresence();
  const [asked, setAsked] = useState(false);
  const [opened, setOpened] = useState(false);
  return <section aria-label={t.titulo} className="space-y-3">
    {leg && <div className={asked ? 'rounded-xl border border-amber-300 bg-amber-50 p-3' : opened ? 'contents' : 'hidden'}>
      {asked && <Notice className="font-semibold">{t.mudancas}</Notice>}
      <div className={simpleScope}><Suspense fallback={null}>
        <RideAmendmentPanel legId={leg.id} legStatus={leg.status} onChanged={reload} onAttention={setAsked} pushed={pushed} />
      </Suspense></div>
    </div>}
    <details onToggle={event => { if (event.target === event.currentTarget) setOpened(event.currentTarget.open); }}>
      <summary className={summary}>{t.titulo} {arrow}</summary>
      <div className="space-y-3">
        {leg && <>
          <StopRide leg={leg} busy={busy} run={run} />
          <Section title={t.ajuda}><RideSafety leg={leg.id} status={leg.status} onChange={reload} /></Section>
          {!dashboard.simulation && ['arriving', 'boarded'].includes(leg.status) && <Section title={t.posicao}><RideSignal legId={leg.id} /></Section>}
        </>}
        {later.length > 0 && <Section title={t.reservas}>
          <ul className="space-y-3">{later.map(item => <li key={item.id} className="space-y-2">
            <p>{item.pickup_at && when(item.pickup_at)} <strong className="block">{item.origin} → {item.destination}</strong></p>
            {dashboard.dispatch_waves && <Button variant="simpleSecondary" disabled={busy}
              onClick={() => void run('release:' + item.id, key => releaseReservation(item.id, key))}>{t.devolver}</Button>}
          </li>)}</ul>
        </Section>}
        {driver?.status === 'approved' && <Section title={t.turnos}><DriverShifts dashboard={dashboard} run={run} busy={busy} /></Section>}
        {driver && dashboard.dispatch_waves && <Section title={t.preferencias}><DriverWorkspace {...actions} /></Section>}
        {driver && !dashboard.simulation && <Section title={t.documentos}><DriverDossier onChanged={reload} /></Section>}
        {driver && dashboard.dispatch_waves && <Section title={t.extrato}><DriverEconomics /></Section>}
        {driver && <Section title={t.recebimentos}><RideOrderPayments mode="driver" /></Section>}
        <Link to="/corridas/motorista?completo=1" className="flex min-h-12 items-center border-t border-gray-200 font-semibold text-primary underline">{t.completo}</Link>
      </div>
    </details>
  </section>;
}
