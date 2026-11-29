import { RideOrderPayments } from '../../components/mobility/RideOrderPayments';
import { DriverCue, OfferAssistance } from '../../components/mobility/safety/PickupCue';
import { RideSafety } from '../../components/mobility/safety/RideSafety';
import { BoardingPin } from '../../components/mobility/safety/RideCommunication';
import { RideDisplayMode } from '../../components/mobility/safety/common';
import { RideAmendmentPanel } from '../../components/mobility/RideAmendmentPanel';
import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import DriverWorkspace from './DriverWorkspace';
import DriverEconomics from './DriverEconomics';
import DriverNavigation from './DriverNavigation';
import { decideOffer, releaseReservation } from '../../services/driverJourney';
import { RideAftercare } from '../../components/mobility/RideAftercare';
import { DriverLegPoints } from '../../components/mobility/RouteCases';
import DriverSignals, { DriverAlerts } from '../../components/mobility/DriverSignals';
import RequireSession from '../../components/RequireSession';
import { formatDateTime } from '../../components/admin/format';
import { dangerButton, inputClass, primaryButton, secondaryButton } from '../../components/admin/styles';
import { Card, EmptyState, Field } from '../../components/admin/ui';
import { formatCents } from '../../lib/money';
import { formatDateBR, todayInSaoPaulo } from '../../lib/timezone';
import { acceptRideOffer, applyDriver, declineRideOffer, setDriverOnline, transitionRide } from '../../services/rides';
import { markAtPickup } from '../../services/driverDossier';
import DriverDossier from './DriverDossier';
import DriverShifts from './DriverShifts';
import DriverConsole, { type ConsoleActions } from './DriverConsole';
import { DRIVER_VEHICLES, mobilityLabel, type Vehicle } from './driverLabels';

// Stage 6 panels load only when a driver has something of these modes to see.
const DriverModeTasks = lazy(() => import('../../components/mobility/modes/DriverModeTasks'));
const ExtensionPanel = lazy(() => import('../../components/mobility/modes/ExtensionPanel'));
const TaxiRefusalSlot = lazy(() => import('../../components/mobility/modes/par603/TaxiRefusalSlot'));
const BLOCK_ACTIVE = ['accepted', 'arriving', 'boarded'];

const NEXT_STEP = {
  accepted: { to: 'arriving', label: 'Indicar saída para o embarque' },
  arriving: { to: 'boarded', label: 'Confirmar embarque' },
  boarded: { to: 'completed', label: 'Confirmar fim do trecho' },
} as const;

function DriverPanel(actions: ConsoleActions) {
  const { dashboard, userId, busy, run, reload } = actions;
  const [vehicle, setVehicle] = useState<Vehicle>('compact');
  const driver = dashboard.driver;
  const valid = driver?.status === 'approved' && driver.valid_until != null && driver.valid_until >= todayInSaoPaulo();
  const assigned = dashboard.rides.flatMap((ride) => ride.legs.filter((leg) => leg.driver_id === userId));
  return (
    <>
      <nav aria-label="Alternar modo" className="flex gap-4 text-sm">
        <strong>Modo motorista</strong><Link className="underline" to="/corridas">Passageiro</Link>
        <Link className="underline" to="/pro">Prestador</Link>
        <Link className="underline" to="/corridas/frota">Frota</Link>
      </nav>
      <Card className="space-y-3">
        <h2 className="font-semibold text-gray-900">Cadastro de motorista</h2>
        {driver && (
          <p className="text-sm">
            {mobilityLabel(driver.status)} · {mobilityLabel(driver.vehicle)}
            {driver.valid_until && ` · Validade até ${formatDateBR(driver.valid_until)}`}
          </p>
        )}
        {(!driver || driver.status === 'rejected') && (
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
        )}
        {driver && !dashboard.simulation && <DriverDossier onChanged={reload} />}
        {driver?.status === 'approved' &&
          ((valid && dashboard.dispatch_enabled && (dashboard.simulation || !!driver.shifts?.length)) || driver.online) && (
            <button
              type="button"
              className={secondaryButton}
              disabled={busy}
              onClick={() => void run(`online:${!driver.online}`, () => setDriverOnline(!driver.online))}
            >
              {driver.online ? 'Parar de receber ofertas' : 'Ficar disponível para ofertas'}
            </button>
          )}
        {driver?.status === 'approved' && !valid && (
          <p className="text-sm text-amber-800">Cadastro vencido. Peça a revisão da validade à operação.</p>
        )}
      </Card>
      {driver && dashboard.dispatch_waves && <DriverWorkspace {...actions}/>}
      {valid && driver && <DriverShifts dashboard={dashboard} run={run} busy={busy} />}
      {driver && !dashboard.dispatch_enabled && (
        <p role="status" className="text-sm text-gray-700">
          O recebimento de novas ofertas está pausado neste ambiente.
        </p>
      )}
      {valid && driver?.online && dashboard.dispatch_enabled && (
        <section aria-label="Ofertas disponíveis" className="space-y-2">
          <h2 className="text-lg font-semibold">Ofertas disponíveis</h2>
          {!dashboard.simulation && <DriverAlerts />}
          {dashboard.offers.length === 0 && <EmptyState>Nenhuma oferta disponível agora.</EmptyState>}
          <ul className="space-y-2">
            {dashboard.offers.map((offer) => (
              <li key={offer.leg_id}>
                <OfferAssistance leg={offer.leg_id}/>
                <Card className="space-y-2">
                  <p className="font-semibold">
                    {offer.origin} → {offer.destination}
                  </p>
                  <p className="text-sm">
                    {formatDateTime(offer.pickup_at) || 'Saída imediata'} · Sua parte {formatCents(offer.driver_cents)}
                    {offer.approach_minutes != null && ` · Aproximação estimada pela área: ${offer.approach_minutes} min`}
                  </p>
                  {offer.expires_at && <p className="text-sm">
                    {offer.scheduled && 'Reserva · '}Oferta até {formatDateTime(offer.expires_at)} · Aproximação {((offer.approach_meters ?? 0)/1000).toLocaleString('pt-BR')} km.
                    {' '}Com passageiro {((offer.trip_meters ?? 0)/1000).toLocaleString('pt-BR')} km, {offer.trip_minutes} min.
                    {' '}{offer.cost_cents == null ? 'Custo próprio por km não informado.' : 'Custo próprio estimado '+formatCents(offer.cost_cents)+'.'}
                  </p>}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={primaryButton}
                      disabled={busy}
                      onClick={() => void run(`accept:${offer.leg_id}`, (key) => offer.expires_at ? decideOffer(offer.leg_id,key,offer.expires_at,true) : acceptRideOffer(offer.leg_id, key))}
                    >
                      Aceitar trecho
                    </button>
                    <button
                      type="button"
                      className={secondaryButton}
                      disabled={busy}
                      onClick={() => void run(`decline:${offer.leg_id}`, (key) => offer.expires_at ? decideOffer(offer.leg_id,key,offer.expires_at,false) : declineRideOffer(offer.leg_id, key))}
                    >
                      Recusar oferta
                    </button>
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      )}
      {valid && driver && (
        <Suspense fallback={null}>
          <DriverModeTasks onChanged={reload} />
        </Suspense>
      )}
      {assigned.length > 0 && (
        <section aria-label="Seus trechos" className="space-y-2">
          <h2 className="text-lg font-semibold">Seus trechos</h2>
          <ul className="space-y-2">
            {assigned.map((leg) => {
              const step = Object.hasOwn(NEXT_STEP, leg.status) ? NEXT_STEP[leg.status as keyof typeof NEXT_STEP] : undefined;
              return (
                <li key={leg.id}>
                  <Card className="space-y-2">
                    <p className="font-semibold">
                      {leg.origin} → {leg.destination}
                    </p>
                    <p className="text-sm">
                      {formatDateTime(leg.pickup_at) || 'Saída imediata'} · {mobilityLabel(leg.status)}
                      {leg.driver_cents !== null && ` · Sua parte ${formatCents(leg.driver_cents)}`}
                    </p>
                    {step && dashboard.dispatch_waves && <DriverNavigation key={leg.id+leg.status} leg={leg.id} phase={leg.status}/>}
                    {leg.status==='accepted' && <Suspense fallback={null}><TaxiRefusalSlot key={leg.id} legId={leg.id} onDone={reload}/></Suspense>}
                    {leg.status==='accepted' && dashboard.dispatch_waves && dashboard.rides.some(r=>r.scheduled_at && r.legs.some(l=>l.id===leg.id)) && (
                      <button type="button" className={secondaryButton} disabled={busy} onClick={()=>void run('release:'+leg.id,key=>releaseReservation(leg.id,key))}>
                        Devolver reserva para substituição
                      </button>)}
                    {step && !dashboard.simulation && (
                      <>
                        <DriverLegPoints legId={leg.id} />
                        <DriverSignals legId={leg.id} canLocate={leg.status === 'arriving' || leg.status === 'boarded'} />
                      </>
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
{step.to==='boarded' ? <><BoardingPin leg={leg.id} driver refresh={reload}/><DriverCue leg={leg.id}/></> : (<button
                          type="button"
                          disabled={busy}
                          className={primaryButton}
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
                    <RideOrderPayments mode="driver-leg" legId={leg.id} completed={leg.status==='completed'} />
                    <RideSafety status={leg.status} leg={leg.id} onChange={reload}/>
                    <RideAmendmentPanel legId={leg.id} legStatus={leg.status} onChanged={reload} />
                    {BLOCK_ACTIVE.includes(leg.status) && (
                      <Suspense fallback={null}>
                        <ExtensionPanel legId={leg.id} legStatus={leg.status} onChanged={reload} />
                      </Suspense>
                    )}
                    <RideAftercare legId={leg.id} completed={leg.status === 'completed'} />
                  </Card>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {driver && dashboard.dispatch_waves && <DriverEconomics/>}
    </>
  );
}

export default function Motorista() {
  return (
    <RequireSession>
      <div className="max-w-3xl mx-auto px-4 py-6">
        <RideDisplayMode/>
        <DriverConsole title="Painel do motorista" content={DriverPanel} />
        <RideOrderPayments mode="driver" />
      </div>
    </RequireSession>
  );
}
