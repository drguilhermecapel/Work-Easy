import { lazy, Suspense, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import ErrorAlert from '../../components/ErrorAlert';
import { PassengerCue } from '../../components/mobility/safety/PickupCue';
import { RideSafety } from '../../components/mobility/safety/RideSafety';
import { TripProgress } from '../../components/mobility/TripProgress';
import { RideAmendmentPanel } from '../../components/mobility/RideAmendmentPanel';
import { RideOrderPayments } from '../../components/mobility/RideOrderPayments';
import { RideCheckout } from '../../components/mobility/RideCheckout';
import { RideAftercare } from '../../components/mobility/RideAftercare';
import { transitionRide, type RideLeg } from '../../services/rides';
import RideDriverIdentity from './RideDriverIdentity';
import { blockReadable, fare, fundingLabel, path, payers, reserveOpen, secondary, statusNames, when } from './rideLabels';

// Stage 5 (who rides and who pays): each piece loads only for the leg that needs it.
const UseVoucher = lazy(() => import('../../components/mobility/business/UseVoucher'));
const GuardianWatch = lazy(() => import('../../components/mobility/parties/DependentPanel').then(m => ({ default: m.GuardianWatch })));
// Stage 6 (modalities): the reserve terms of a scheduled leg and the hourly block of a leg, read by their own panels.
const ReservePanel = lazy(() => import('../../components/mobility/modes/ReservePanel'));
const ExtensionPanel = lazy(() => import('../../components/mobility/modes/ExtensionPanel'));
// Other ride apps for a leg whose search ended without a driver; loads only for such a leg.
const ExternalRideApps = lazy(() => import('../../components/mobility/ExternalRideApps'));

/**
 * A labelled group of the secondary panels of a leg. Its panels are always mounted, open or not, so each one
 * reads the server exactly as before. It starts open when `attention` is set and opens again whenever
 * `attention` rises; the passenger may close it at any time.
 */
function LegSection({ title, attention, hint, children }: { title: string; attention: boolean; hint?: string; children: ReactNode }) {
  const [open, setOpen] = useState(attention);
  const [seen, setSeen] = useState(attention);
  if (attention !== seen) {
    setSeen(attention);
    if (attention) setOpen(true);
  }
  return <details open={open} onToggle={event => setOpen(event.currentTarget.open)} className="rounded-xl border border-gray-200 bg-white p-3">
    <summary className="cursor-pointer font-semibold">{title}{attention && hint && <span className="text-sm font-normal"> · {hint}</span>}</summary>
    <div className="mt-2 space-y-2">{children}</div>
  </details>;
}

export default function JourneyLeg({ leg, onChange, canCancel, simulation, areas, passenger, dependent, scheduled, otherApps = false }: { otherApps?: boolean; areas:string[]; passenger:boolean; leg: RideLeg; onChange: () => void; canCancel: boolean; simulation: boolean; dependent?: string; scheduled?: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const cancelKey = useRef<string | null>(null);
  // The amendment panel says, from what it already reads, whether a decision of the viewer is pending.
  const [amendmentWaits, setAmendmentWaits] = useState(false);
  const completed = leg.status === 'completed';
  const active = !['completed', 'cancelled', 'unknown'].includes(leg.status);
  const funding = fundingLabel(leg.funding);
  async function cancel() {
    setBusy(true);
    setFailure(null);
    cancelKey.current ??= crypto.randomUUID();
    try {
      await transitionRide(leg.id, 'cancelled', cancelKey.current);
      setConfirm(false);
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
      onChange();
    }
  }
  return <li id={'trecho-' + leg.id} tabIndex={-1} className="scroll-mt-20 space-y-2 border-l-2 border-primary/30 pl-3">
    <p className="font-medium">{path(leg, leg.funding)}</p>
    <p>{statusNames[leg.status] ?? leg.status} · {leg.pickup_at ? when(leg.pickup_at) : 'Saída imediata'}</p>
    <p className="text-sm">Pagador: {payers[leg.payer]} · Preço: {fare(leg.fare_cents)}</p>
    {funding && <p className="text-sm">{funding}</p>}
    {dependent !== undefined && <Suspense fallback={null}><GuardianWatch leg={leg.id} label={dependent} /></Suspense>}
    {leg.next_booking_id && <Link className="text-sm text-primary underline" to={`/atendimentos/${leg.next_booking_id}`}>Abrir meu atendimento seguinte</Link>}
    {leg.can_view_driver_identity && <RideDriverIdentity legId={leg.id} />}
    {leg.dispatch_state==='no_driver' && <p role="status">A busca terminou sem motorista disponível. Consulte o plantão para reagendar ou cancelar.</p>}
    {/* The trip on the WorkEasy network stays as it is: opening another app neither cancels nor changes it. */}
    {leg.dispatch_state==='no_driver' && otherApps && passenger && dependent === undefined && <Suspense fallback={null}><ExternalRideApps leg routeId={leg.id} level={4} /></Suspense>}
    {leg.pickup_estimate && <p>Previsão de embarque deste trecho: {when(leg.pickup_estimate)}.</p>}
    {leg.status === 'unknown' && <p className="rounded-xl bg-amber-50 p-3 text-sm">A operação está conferindo este trecho e os valores devidos. Aguarde a conciliação antes de solicitar outra viagem.</p>}
    <TripProgress legId={leg.id} />
    {passenger && leg.status==='arriving' && <PassengerCue leg={leg.id}/>}
    {passenger && <RideSafety status={leg.status} leg={leg.id} onChange={onChange}/>}
    {/* The state of the reservation and the terms of the hourly block are read without opening anything, and their notices are announced. */}
    {scheduled && reserveOpen.includes(leg.status) && <Suspense fallback={null}><ReservePanel leg={leg} passenger={passenger} onChanged={onChange} /></Suspense>}
    {blockReadable.includes(leg.status) && <Suspense fallback={null}><ExtensionPanel legId={leg.id} legStatus={leg.status} onChanged={onChange} /></Suspense>}
    <LegSection title="Alterar viagem" attention={amendmentWaits} hint="aguarda sua decisão">
      <RideAmendmentPanel legId={leg.id} legStatus={leg.status} areas={areas} onChanged={onChange} onAttention={setAmendmentWaits} />
    </LegSection>
    {/* Payment and the documents of the trip matter once the leg is completed: both groups start open then. */}
    <LegSection title="Pagamento" attention={completed}>
      {completed && leg.funding?.kind === 'voucher' && leg.funding.role === 'rider' &&
        <Suspense fallback={null}><UseVoucher legId={leg.id} onChange={onChange} /></Suspense>}
      <RideOrderPayments legId={leg.id} completed={completed} />
      {completed && <RideCheckout legId={leg.id} simulation={simulation} />}
    </LegSection>
    <LegSection title={completed ? 'Depois da viagem: ajuda, recibo e avaliação' : 'Ajuda com o trecho'} attention={completed}>
      <RideAftercare legId={leg.id} completed={completed} />
    </LegSection>
    {active && canCancel && (confirm ? <div className="space-y-2">
      <p>O cancelamento afeta este trecho. A reserva do serviço segue suas próprias regras.</p>
      <p>Pagador previsto · {payers[leg.payer]}. Preço vigente · {fare(leg.fare_cents)}. A taxa de cancelamento cobrada automaticamente do pagador é {fare(0)}.</p>
      {leg.status !== 'requested'
        ? <p>O plantão apura à parte qualquer despesa de mobilização, espera ou viagem já iniciada. Após embarque, aguarde a confirmação do resultado antes de reservar outro transporte.</p>
        : <p>O pedido ainda está sem motorista atribuído. Você pode revisar a rota ou escolher outro horário antes de cancelar.</p>}
      <button type="button" className={secondary} disabled={busy} onClick={() => void cancel()}>Confirmar cancelamento do trecho</button>{' '}
      <button type="button" className="underline" disabled={busy} onClick={() => setConfirm(false)}>Voltar</button>
    </div> : <button type="button" className="text-sm underline" onClick={() => setConfirm(true)}>Cancelar trecho</button>)}
    <ErrorAlert error={failure} />
  </li>;
}
