import { RideOrderPayments } from '../../components/mobility/RideOrderPayments';
import { DriverCue } from '../../components/mobility/safety/PickupCue';
import { RideSafety } from '../../components/mobility/safety/RideSafety';
import { BoardingPin } from '../../components/mobility/safety/RideCommunication';
import { RideDisplayMode } from '../../components/mobility/safety/common';
import { Restrictions } from '../../components/mobility/safety/Trust';
import { RideAmendmentPanel } from '../../components/mobility/RideAmendmentPanel';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { ArrowUpRight, CalendarClock, CarFront, ChevronDown, ClipboardList, History, MapPin, Radio, ShieldCheck, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import DriverOfferCard from './DriverOfferCard';
import DriverWorkspace from './DriverWorkspace';
import DriverEconomics from './DriverEconomics';
import DriverNavigation from './DriverNavigation';
import { releaseReservation } from '../../services/driverJourney';
import { RideAftercare } from '../../components/mobility/RideAftercare';
import DriverSignals, { DriverAlerts } from '../../components/mobility/DriverSignals';
import { useAuth } from '../../contexts/AuthContext';
import RequireSession from '../../components/RequireSession';
import { formatDateTime } from '../../components/admin/format';
import { dangerButton, inputClass, primaryButton, secondaryButton } from '../../components/admin/styles';
import { Field } from '../../components/admin/ui';
import { formatCents } from '../../lib/money';
import { formatDateBR, todayInSaoPaulo } from '../../lib/timezone';
import { useRideSurface } from '../../lib/useRidesShown';
import { applyDriver, setDriverOnline, transitionRide, type RideLeg } from '../../services/rides';
import { markAtPickup } from '../../services/driverDossier';
import DriverDossier from './DriverDossier';
import DriverShifts from './DriverShifts';
import DriverConsole, { type ConsoleActions } from './DriverConsole';
import { DRIVER_VEHICLES, mobilityLabel, type Vehicle } from './driverLabels';

// Stage 6 panels load only when a driver has something of these modes to see.
const DriverOnline = lazy(() => import('../../components/mobility/DriverOnline'));
const DriverModeTasks = lazy(() => import('../../components/mobility/modes/DriverModeTasks'));
const ExtensionPanel = lazy(() => import('../../components/mobility/modes/ExtensionPanel'));
const TaxiRefusalSlot = lazy(() => import('../../components/mobility/modes/par603/TaxiRefusalSlot'));
const BLOCK_ACTIVE = ['accepted', 'arriving', 'boarded'];

const NEXT_STEP = {
  accepted: { to: 'arriving', label: 'Indicar saída para o embarque' },
  arriving: { to: 'boarded', label: 'Confirmar embarque' },
  boarded: { to: 'completed', label: 'Confirmar fim do trecho' },
} as const;

const surface = 'rounded-3xl border border-slate-200 bg-white shadow-sm';
const action = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 font-bold text-white hover:bg-primary-strong disabled:opacity-50';

function DriverSection({ title, icon, children, open }: { title: string; icon: ReactNode; children: ReactNode; open?: boolean }) {
  return <details open={open} className="group border-b border-slate-200 last:border-0">
    <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 px-4 py-3 text-sm font-semibold text-slate-800 sm:px-5">
      <span className="text-primary" aria-hidden="true">{icon}</span>
      <span className="flex-1">{title}</span>
      <ChevronDown size={17} aria-hidden="true" className="group-open:rotate-180"/>
    </summary>
    <div className="min-w-0 space-y-3 px-4 pb-5 sm:px-5">{children}</div>
  </details>;
}

function DriverLegCard({ leg, actions }: { leg: RideLeg; actions: ConsoleActions }) {
  const { dashboard, busy, run, reload } = actions;
  const scheduled = dashboard.rides.some((ride) => ride.scheduled_at && ride.legs.some((item) => item.id === leg.id));
  const step = Object.hasOwn(NEXT_STEP, leg.status) ? NEXT_STEP[leg.status as keyof typeof NEXT_STEP] : undefined;
  return <article className={surface + ' min-w-0 space-y-4 p-4 sm:p-6'}>
    <header>
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-primary">
        <MapPin size={17} aria-hidden="true"/>{mobilityLabel(leg.status)}
      </p>
      <h3 className="break-words text-xl font-bold tracking-tight text-slate-950">{leg.origin} → {leg.destination}</h3>
      <p className="mt-1 text-sm text-slate-600">
        {formatDateTime(leg.pickup_at) || 'Saída imediata'}
        {leg.driver_cents != null && ` · Sua parte ${formatCents(leg.driver_cents)}`}
      </p>
    </header>
      {step && (dashboard.dispatch_waves || !dashboard.simulation) && (
        <DriverNavigation key={leg.id+leg.status} leg={leg.id} phase={leg.status} disabled={busy} directions={!!dashboard.dispatch_waves} />
      )}
      {step && (
        <div className="flex flex-wrap gap-2">
          {leg.status === 'arriving' && (
            <button
              type="button"
              disabled={busy}
              className={secondaryButton}
              onClick={() => void run(`${leg.id}:at-pickup`, () => markAtPickup(leg.id))}
            >
              Cheguei ao local de embarque
            </button>
          )}
          {step.to === 'boarded' ? <><BoardingPin leg={leg.id} driver refresh={reload}/><DriverCue leg={leg.id}/></> : (<button
            type="button"
            disabled={busy}
            className={action}
            onClick={() => void run(`${leg.id}:${step.to}`, (key) => transitionRide(leg.id, step.to, key))}
          >
            {step.label}
          </button>)}
          {leg.can_cancel && leg.status !== 'boarded' && (
            <button
              type="button"
              disabled={busy}
              className={secondaryButton}
              onClick={() => void run(`${leg.id}:cancelled`, (key) => transitionRide(leg.id, 'cancelled', key))}
            >
              Cancelar trecho
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            className={dangerButton}
            onClick={() => void run(`${leg.id}:unknown`, (key) => transitionRide(leg.id, 'unknown', key))}
          >
            Informar interrupção e pedir apuração
          </button>
        </div>
      )}
      {leg.status==='accepted' && <Suspense fallback={null}><TaxiRefusalSlot key={leg.id} legId={leg.id} onDone={reload}/></Suspense>}
      {leg.status === 'accepted' && dashboard.dispatch_waves && scheduled && (
        <button type="button" className={secondaryButton} disabled={busy} onClick={()=>void run('release:'+leg.id,key=>releaseReservation(leg.id,key))}>
          Devolver reserva para substituição
        </button>)}
      {step && !dashboard.simulation && (
        <DriverSignals legId={leg.id} canLocate={leg.status === 'arriving' || leg.status === 'boarded'} />
      )}
      <RideOrderPayments mode="driver-leg" legId={leg.id} completed={leg.status==='completed'} />
      <RideSafety status={leg.status} leg={leg.id} onChange={reload}/>
      <RideAmendmentPanel legId={leg.id} legStatus={leg.status} onChanged={reload} />
      {BLOCK_ACTIVE.includes(leg.status) && (
        <Suspense fallback={null}>
          <ExtensionPanel legId={leg.id} legStatus={leg.status} onChanged={reload} />
        </Suspense>
      )}
      <RideAftercare legId={leg.id} completed={leg.status === 'completed'} />
  </article>;
}

function DriverPanel(actions: ConsoleActions) {
  const { shown: extras } = useRideSurface('rideExtras');
  const { dashboard, userId, busy, run, reload } = actions;
  const [vehicle, setVehicle] = useState<Vehicle>('compact');
  const driver = dashboard.driver;
  const valid = driver?.status === 'approved' && driver.valid_until != null && driver.valid_until >= todayInSaoPaulo();
  const assigned = dashboard.rides.flatMap((ride) => ride.legs.filter((leg) => leg.driver_id === userId));
  const active = assigned.filter((leg) => BLOCK_ACTIVE.includes(leg.status));
  const history = assigned.filter((leg) => !BLOCK_ACTIVE.includes(leg.status));
  const canToggle = driver?.status === 'approved' && (driver.online ||
    (valid && dashboard.dispatch_enabled && (dashboard.simulation || !!driver.shifts?.length)));
  const receiving = valid && driver?.online && dashboard.dispatch_enabled;
  const needsShift = valid && !dashboard.simulation && dashboard.dispatch_enabled && !driver?.online && !driver?.shifts?.length;

  const toggle = canToggle && <button type="button"
    className="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-white px-5 py-3 font-bold text-slate-950 hover:bg-slate-100 disabled:opacity-60 sm:w-auto"
    disabled={busy} onClick={() => void run(`online:${!driver.online}`, () => setDriverOnline(!driver.online))}>
    {driver.online ? 'Parar de receber ofertas' : 'Ficar disponível para ofertas'}
  </button>;

  return <div className="space-y-5">
    {active.length > 0 && <section aria-labelledby="driver-active-trip" className="space-y-2">
      <h2 id="driver-active-trip" className="text-lg font-bold text-slate-950">Corrida em andamento</h2>
      {active.map((leg) => <DriverLegCard key={leg.id} leg={leg} actions={actions} />)}
    </section>}
    {receiving && dashboard.offers.length > 0 && (
      <section aria-labelledby="driver-offer-list" className="space-y-2">
        <h2 id="driver-offer-list" className="text-lg font-bold text-slate-950">Ofertas disponíveis</h2>
        <ul className="grid gap-3 lg:grid-cols-2">
          {dashboard.offers.map((offer) => (
            <li key={offer.leg_id + ':' + (offer.expires_at ?? '')}>
              <DriverOfferCard offer={offer} busy={busy} run={run}/>
            </li>
          ))}
        </ul>
      </section>
    )}

    <section aria-labelledby="driver-availability" className="rounded-3xl bg-[#14233a] p-5 text-white sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-200">
            <Radio size={18} aria-hidden="true"/>Disponibilidade
          </p>
          <h2 id="driver-availability" className="text-2xl font-bold tracking-tight">
            {driver ? (receiving ? 'Disponível para corridas' : 'Fora de serviço') : 'Cadastro de motorista'}
          </h2>
          {driver && <p className="mt-2 text-sm text-slate-200">{mobilityLabel(driver.vehicle)} · {mobilityLabel(driver.status)}
            {driver.valid_until && ` · Validade até ${formatDateBR(driver.valid_until)}`}</p>}
        </div>
        <div aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white/10"><CarFront size={25}/></div>
      </div>
      {driver && !dashboard.simulation ? <Suspense fallback={toggle}><DriverOnline userId={userId} onChange={reload}>{toggle}</DriverOnline></Suspense> : toggle}
      {driver?.status === 'approved' && !valid && <p className="mt-4 text-sm text-amber-200">Cadastro vencido. Peça a revisão da validade à operação.</p>}
      {needsShift && <p className="mt-3 text-sm text-slate-200">Escolha um horário abaixo para receber corridas.</p>}
      {driver && !dashboard.dispatch_enabled && <p role="status" className="mt-3 text-sm text-slate-200">O recebimento de novas ofertas está pausado neste ambiente.</p>}
      {receiving && dashboard.offers.length === 0 && <p className="mt-3 text-sm text-slate-200">Nenhuma oferta disponível agora.</p>}
      {receiving && !dashboard.simulation && <div className="mt-4 rounded-xl bg-white p-3 text-slate-900"><DriverAlerts /></div>}
    </section>

    {!!driver?.restrictions?.length && <section aria-labelledby="driver-restriction" className={surface + ' space-y-3 p-5'}>
      <h2 id="driver-restriction" className="text-lg font-bold text-slate-950">Restrição da operação</h2>
      {driver.restrictions.some(r => r.state !== 'lifted' && new Date(r.until) > new Date()) && <p>Enquanto a restrição dura, você não recebe novas corridas, e as que não começaram passam para outro motorista ou esperam a operação.</p>}
      <Restrictions list={driver.restrictions} refresh={reload}/>
    </section>}

    {(!driver || driver.status === 'rejected') && <div className={surface + ' p-5'}>
      <form
        className="space-y-3 max-w-sm"
        onSubmit={(event) => {
          event.preventDefault();
          void run(`apply:${vehicle}`, () => applyDriver(vehicle));
        }}
      >
        <Field id="tipo-veiculo" label="Categoria do veículo">
          <select id="tipo-veiculo" className={inputClass} value={vehicle} onChange={(e) => setVehicle(e.target.value as Vehicle)}>
            {Object.entries(DRIVER_VEHICLES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        <button type="submit" disabled={busy} className={primaryButton}>
          Enviar para revisão
        </button>
      </form>
    </div>}
    {valid && driver && <Suspense fallback={null}><DriverModeTasks onChanged={reload} /></Suspense>}

    <section aria-label="Área do motorista" className={surface + ' overflow-hidden'}>
      {valid && driver && <DriverSection open={needsShift || undefined} title="Turnos e oportunidades" icon={<CalendarClock size={19}/>}>
        <DriverShifts dashboard={dashboard} run={run} busy={busy}/>
        {dashboard.dispatch_waves && <DriverWorkspace {...actions}/>}
      </DriverSection>}
      {!valid && driver && dashboard.dispatch_waves && <DriverSection title="Preferências e oportunidades" icon={<CalendarClock size={19}/>}>
        <DriverWorkspace {...actions}/>
      </DriverSection>}
      {driver && !dashboard.simulation && <DriverSection title="Documentos do cadastro" icon={<ShieldCheck size={19}/>}>
        <DriverDossier onChanged={reload}/>
      </DriverSection>}
      {driver && dashboard.dispatch_waves && <DriverSection title="Ganhos das corridas" icon={<Wallet size={19}/>}>
        <DriverEconomics/>
      </DriverSection>}
      {history.length > 0 && <DriverSection title="Histórico e atendimento de trechos" icon={<History size={19}/>}>
        {history.map((leg) => <DriverLegCard key={leg.id} leg={leg} actions={actions}/>)}
      </DriverSection>}
      <nav aria-label="Alternar modo" className="flex flex-wrap items-center gap-x-5 gap-y-1 px-5 py-2 text-sm font-semibold text-slate-700">
        <Link className="inline-flex min-h-11 items-center gap-1" to="/corridas">Passageiro <ArrowUpRight size={15} aria-hidden="true"/></Link>
        <Link className="inline-flex min-h-11 items-center gap-1" to="/pro">Prestador <ArrowUpRight size={15} aria-hidden="true"/></Link>
        {extras && <Link className="inline-flex min-h-11 items-center gap-1" to="/corridas/frota">Frota <ArrowUpRight size={15} aria-hidden="true"/></Link>}
      </nav>
    </section>
  </div>;
}

export default function Motorista() {
  const auth = useAuth();
  if (auth.mode === 'demo') return <section className="mx-auto max-w-md space-y-4 px-5 py-10">
    <CarFront size={32} className="text-primary" aria-hidden="true"/>
    <h1 className="text-3xl font-bold tracking-tight">Painel do motorista</h1>
    <p role="status" className="text-slate-600">O acesso do motorista requer uma conta no ambiente conectado do WorkEasy.</p>
    <Link className="inline-flex min-h-11 items-center gap-2 font-semibold text-primary" to="/corridas">Voltar para Corridas <ArrowUpRight size={17} aria-hidden="true"/></Link>
  </section>;
  return <RequireSession>
    <div className="min-h-[70dvh] bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-5 sm:px-6 sm:py-8">
        <DriverConsole title="Painel do motorista" content={DriverPanel} driverView/>
        <div className={surface + ' overflow-hidden'}>
          <DriverSection title="Recebimentos e carteira" icon={<Wallet size={19}/>}>
            <RideOrderPayments mode="driver"/>
          </DriverSection>
          <DriverSection title="Opções de exibição" icon={<ClipboardList size={19}/>}>
            <RideDisplayMode/>
          </DriverSection>
        </div>
      </div>
    </div>
  </RequireSession>;
}
