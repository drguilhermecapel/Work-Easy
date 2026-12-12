import { PassengerCue } from '../../components/mobility/safety/PickupCue';
import { RideSafety } from '../../components/mobility/safety/RideSafety';
import { RideDisplayMode } from '../../components/mobility/safety/common';
import {PassengerRideUpdates} from '../../components/mobility/PassengerRideUpdates';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowDown, CarFront, ChevronDown, LocateFixed, MapPin, Search } from 'lucide-react';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import RequireSession from '../../components/RequireSession';
import { TripProgress } from '../../components/mobility/TripProgress';
import { RideAmendmentPanel } from '../../components/mobility/RideAmendmentPanel';
import { RouteCases } from '../../components/mobility/RouteCases';
import { listRideRouteCases } from '../../services/rideRoutes';
import type { RouteDetail } from '../../services/rideLocalMap';
import { db, unwrapMaybe } from '../../services/client';
import { QuotePaymentRules, RideOrderPayments } from '../../components/mobility/RideOrderPayments';
import { RideCheckout } from '../../components/mobility/RideCheckout';
import { RideAftercare } from '../../components/mobility/RideAftercare';
import { useAuth } from '../../contexts/AuthContext';
import { formatCents } from '../../lib/money';
import { cleanRideDestination, RIDE_DESTINATION_PARAM } from '../../lib/rideEntry';
import { backendEnabled } from '../../lib/supabase';
import { APP_TIME_ZONE } from '../../lib/timezone';
import { useAsync } from '../../lib/useAsync';
import { getBooking, listMyBookings } from '../../services/bookings';
import { parties } from '../../services/rideParties';
import { consentToRide, getRideDashboard, transitionRide, type RideFunding, type RideLeg, type RidePayerLabel, type RideQuote } from '../../services/rides';
import QuoteForm from './QuoteForm';
import RideDriverIdentity from './RideDriverIdentity';

const Ensaio = lazy(() => import('./Ensaio'));
const RideWelcome = lazy(() => import('./RideWelcome'));
const LocalRideMap = lazy(() => import('../../components/mobility/LocalRideMap'));

// Stage 5 (who rides and who pays): each piece loads only for the quote or leg that needs it.
const invites = () => import('../../components/mobility/parties/InviteRider');
const InviteRider = lazy(invites);
const SentRiderInvites = lazy(() => invites().then(m => ({ default: m.SentRiderInvites })));
const UseVoucher = lazy(() => import('../../components/mobility/business/UseVoucher'));
const GuardianWatch = lazy(() => import('../../components/mobility/parties/DependentPanel').then(m => ({ default: m.GuardianWatch })));
// Stage 6 (modalities): the reserve terms of a scheduled leg and the hourly block of a leg, read by their own panels.
const ReservePanel = lazy(() => import('../../components/mobility/modes/ReservePanel'));
const ExtensionPanel = lazy(() => import('../../components/mobility/modes/ExtensionPanel'));
const reserveOpen = ['requested', 'accepted'];
const blockReadable = ['requested', 'accepted', 'arriving', 'boarded'];
/** The stage 6 modality of a quote leg, as the quote states it; empty for an ordinary ride. */
function modeLabel(leg: { block?: string; block_minutes?: number; intercity?: boolean; empty_return_cents?: number | null }) {
  if (leg.block) return `Por hora · bloco de ${leg.block_minutes ? leg.block_minutes + ' min' : leg.block} · excedente só com extensão aceita`;
  if (leg.intercity) return 'Entre municípios' + (typeof leg.empty_return_cents === 'number' ? ` · retorno do motorista sem passageiro ${formatCents(leg.empty_return_cents)}, incluído no preço` : '');
  return '';
}

const fare = (value: number | null | undefined) => typeof value === 'number' ? formatCents(value) : 'Restrito ao pagador';
const payers: Record<RidePayerLabel, string> = {
  passenger: 'Passageiro', client: 'Cliente', provider: 'Profissional',
  sponsor: 'Quem pediu a viagem', family: 'Grupo familiar', companion: 'Acompanhante',
};
const mandates = { sponsor: 'quem pediu esta viagem', family: 'o grupo familiar', companion: 'o acompanhante' };
/** The route as the viewer may read it: who pays for somebody else's ride does not see it. */
const path = (leg: { origin: string; destination: string }, funding?: RideFunding | null) =>
  leg.origin === 'Reservado ao passageiro' ? (funding ? 'Trajeto reservado a quem viaja' : 'Trajeto reservado ao profissional') : `${leg.origin} → ${leg.destination}`;
/** Who a funded quote or leg is to the viewer, in one sentence; empty for a plain one. */
function fundingLabel(funding?: RideFunding | null) {
  if (!funding) return '';
  const account = funding.account_name ? ' ' + funding.account_name : '';
  if (funding.kind === 'voucher') {
    const cents = typeof funding.voucher_cents === 'number'
      ? ` · voucher de ${formatCents(funding.voucher_cents)} · ${funding.excess_cents ? `diferença de ${formatCents(funding.excess_cents)} por conta de quem viaja` : 'sem diferença para quem viaja'}`
      : '';
    return `Viagem a trabalho pela empresa${account}${cents}.`;
  }
  const who = (funding.mandate_kind ? mandates[funding.mandate_kind] : 'outra pessoa') + (funding.mandate_kind === 'family' ? account : '');
  if (funding.role === 'rider') return `Quem paga: ${who}. O preço fica com quem paga; o embarque e a ajuda do plantão ficam com você.`;
  if (funding.role === 'payer') return `Você paga esta viagem (${payers[funding.mandate_kind ?? 'passenger'].toLowerCase()}). O trajeto fica reservado a quem viaja.`;
  return `Viagem paga por ${who}.`;
}
const formatTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: APP_TIME_ZONE });
const when = (iso: string) => formatTime.format(new Date(iso));
const statusNames: Record<string, string> = {
  requested: 'Aguardando motorista', offered: 'Em oferta', assigned: 'Motorista confirmado', accepted: 'Motorista confirmado',
  arriving: 'Motorista a caminho do embarque', boarded: 'Em viagem', completed: 'Viagem concluída', cancelled: 'Cancelada',
  unknown: 'Verificação pela operação', scheduled: 'Agendada', awaiting_consent: 'Aguardando aceites',
  declined: 'Recusada', expired: 'Expirada', superseded: 'Substituída', pending: 'Pendente',
};
const primary = 'rounded-xl bg-primary px-4 py-2 font-semibold text-white disabled:opacity-50';
const secondary = 'rounded-xl border border-gray-300 bg-white px-4 py-2 font-semibold text-gray-800 disabled:opacity-50';

function QuoteCard({ quote, now, servicePrice, canRequest, onChange }: { quote: RideQuote; now: number; servicePrice?: number; canRequest: boolean; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const sending = useRef(false);
  const expired = Date.parse(quote.expires_at) <= now;
  const funding = fundingLabel(quote.funding);
  // Untouched standalone quotes may delegate their verified route; the server copies it for the recipient.
  const canInvite = !quote.booking_id && !quote.funding && quote.status === 'awaiting_consent' && !expired && quote.required_from_me &&
    !quote.accepted_by_me && typeof quote.total_cents === 'number' && !quote.legs.some(leg => leg.replaces || leg.next_booking_id);
  async function decide(accept: boolean) {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await consentToRide(quote.id, accept);
      setNotice(accept ? (result.ride_id ? 'Solicitação registrada.' : 'Seu aceite foi registrado. Aguardando os demais participantes.') : 'Transporte recusado.');
      onChange();
    } catch (err) {
      setError(err);
      onChange();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return <article className="space-y-3 rounded-2xl border border-gray-200 bg-white p-5">
    <h3 className="font-semibold">Proposta de transporte · {fare(quote.total_cents)}</h3>
    <QuotePaymentRules quote={quote.id} />
    <p className="text-sm text-gray-600">Válida até {when(quote.expires_at)} (São Paulo). {expired && quote.status === 'awaiting_consent' ? 'Expirada. Solicite outra cotação.' : statusNames[quote.status] ?? quote.status}</p>
    {funding && <p className="text-sm">{funding}</p>}
    {servicePrice !== undefined && quote.total_cents !== null && <p className="text-sm">Serviço {fare(servicePrice)} · Mobilidade {fare(quote.total_cents)} · Total dos componentes {fare(servicePrice + quote.total_cents)}</p>}
    <ol className="space-y-3">{quote.legs.map(leg => <li key={leg.seq} className="border-l-2 border-primary/30 pl-3">
      <p>{path(leg, quote.funding)}</p>
      {modeLabel(leg) && <p className="text-sm font-medium">{modeLabel(leg)}</p>}
      <p className="text-sm text-gray-600">{leg.pickup_at ? when(leg.pickup_at) : 'Saída imediata'} · Pagador: {payers[leg.payer]}</p>
      {typeof leg.duration_minutes === 'number' && <p className="text-sm">
        Rede direta WorkEasy · {leg.duration_minutes} min{typeof leg.meters === 'number' && ` · ${(leg.meters / 1000).toLocaleString('pt-BR')} km`}
      </p>}
      {leg.ride_class && <p className="text-sm">{leg.ride_class}{leg.approach_minutes != null && ' · '+leg.approach_minutes+' min estimados até o embarque'}</p>}
      <p className="text-sm">Preço {fare(leg.fare_cents)} · Extras incluídos {fare(leg.extras_cents)} · Limite {fare(leg.limit_cents)}</p>
      {typeof leg.voucher_cents === 'number' && <p className="text-sm">Voucher da empresa {fare(leg.voucher_cents)} · Diferença por sua conta {fare(leg.excess_cents ?? 0)}</p>}
    </li>)}</ol>
    {quote.required_from_me && quote.status === 'awaiting_consent' && !expired &&
      <div className="flex flex-wrap gap-3">
        {!quote.accepted_by_me && <button className={primary} disabled={busy || !canRequest} onClick={() => void decide(true)}>Aceitar transporte</button>}
        <button className={secondary} disabled={busy} onClick={() => void decide(false)}>{quote.accepted_by_me ? 'Retirar meu aceite' : 'Recusar transporte'}</button>
      </div>}
    {quote.accepted_by_me && quote.status === 'awaiting_consent' && <p>Seu aceite já foi registrado.</p>}
    {canInvite && <Suspense fallback={null}><InviteRider quoteId={quote.id} totalCents={quote.total_cents ?? 0} onIssued={onChange} /></Suspense>}
    {notice && <p role="status">{notice}</p>}
    <ErrorAlert error={error} />
  </article>;
}

function JourneyLeg({ leg, onChange, canCancel, simulation, areas, passenger, dependent, scheduled }: { areas:string[]; passenger:boolean; leg: RideLeg; onChange: () => void; canCancel: boolean; simulation: boolean; dependent?: string; scheduled?: boolean }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>(null);
  const cancelKey = useRef<string | null>(null);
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
    {leg.pickup_estimate && <p>Previsão de embarque deste trecho: {when(leg.pickup_estimate)}.</p>}
    {leg.status === 'unknown' && <p className="rounded-xl bg-amber-50 p-3 text-sm">A operação está conferindo este trecho e os valores devidos. Aguarde a conciliação antes de solicitar outra viagem.</p>}
    <TripProgress legId={leg.id} />
    {leg.status === 'completed' && leg.funding?.kind === 'voucher' && leg.funding.role === 'rider' &&
      <Suspense fallback={null}><UseVoucher legId={leg.id} onChange={onChange} /></Suspense>}
    <RideOrderPayments legId={leg.id} completed={leg.status === 'completed'} />
    <RideAmendmentPanel legId={leg.id} legStatus={leg.status} areas={areas} onChanged={onChange} />
    {scheduled && reserveOpen.includes(leg.status) && <Suspense fallback={null}><ReservePanel leg={leg} passenger={passenger} onChanged={onChange} /></Suspense>}
    {blockReadable.includes(leg.status) && <Suspense fallback={null}><ExtensionPanel legId={leg.id} legStatus={leg.status} onChanged={onChange} /></Suspense>}
    {leg.status === 'completed' && <RideCheckout legId={leg.id} simulation={simulation} />}
    {passenger && leg.status==='arriving' && <PassengerCue leg={leg.id}/>}
    {passenger && <RideSafety status={leg.status} leg={leg.id} onChange={onChange}/>}
    <RideAftercare legId={leg.id} completed={leg.status === 'completed'} />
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

const activeStages = ['boarded', 'arriving', 'accepted', 'assigned', 'offered', 'requested', 'scheduled'];

function PassengerRouteMap({ leg, revision }: { leg: RideLeg; revision: number }) {
  const detail = useAsync(async () => unwrapMaybe<RouteDetail>(
    await db().rpc('ride_navigation_data', { p_leg: leg.id }),
  ), JSON.stringify([leg.id, revision]), { keepDataOnError: false });
  const geometry = detail.data?.geometry;
  if (geometry?.type !== 'LineString' || geometry.coordinates.length < 2) return null;
  const first = geometry.coordinates[0];
  const last = geometry.coordinates[geometry.coordinates.length - 1];
  return <div className="bg-white p-2 text-slate-800 sm:p-3">
    <Suspense fallback={<p role="status" className="p-2">Carregando mapa…</p>}>
      <LocalRideMap label="Percurso da viagem atual" points={[
        { lng: first[0], lat: first[1], label: leg.origin },
        { lng: last[0], lat: last[1], label: leg.destination },
      ]} route={geometry.coordinates} />
    </Suspense>
  </div>;
}

function PassengerArea({ id, userId, destination = '' }: { id: string | null; userId: string; destination?: string }) {
  // The destination of the Home's ride entry is used once: it seeds the first planner and leaves the address,
  // so a reload, the back button or the planner reopened after a quote do not bring the old text back.
  const [seed, setSeed] = useState(destination);
  const [, setQuery] = useSearchParams();
  useEffect(() => {
    if (!destination) return;
    setQuery(current => {
      const next = new URLSearchParams(current);
      next.delete(RIDE_DESTINATION_PARAM);
      return next;
    }, { replace: true });
  }, [destination, setQuery]);
  const result = useAsync(async () => {
    const [dashboard, booking] = await Promise.all([getRideDashboard(), id ? getBooking(id, userId) : Promise.resolve(null)]);
    return { dashboard, booking, loaded: Date.now() };
  }, JSON.stringify([id, userId]));
  const provider = result.data?.booking?.role === 'provider' && result.data.dashboard.quote_enabled;
  const laterBookings = useAsync(async () => {
    if (!provider || !id) return [];
    const current = result.data?.booking;
    const cutoff = Math.max(Date.now(), current?.when?.end.getTime() ?? 0);
    return (await listMyBookings(userId))
      .filter(b => b.id !== id && b.role === 'provider' && b.origin === 'platform' &&
        ['paid', 'accepted'].includes(b.status) && b.when && b.when.start.getTime() >= cutoff)
      .sort((a, b) => a.when!.start.getTime() - b.when!.start.getTime())
      .map(b => ({ id: b.id, label: b.when!.start.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) + ' · ' + b.occupation_slug }));
  }, JSON.stringify([provider, id, userId]));
  const [notice, setNotice] = useState('');
  // A destination typed in the Home's ride entry opens the planner; it only shows where the planner is available.
  const [planner, setPlanner] = useState<'idle' | 'open' | 'closed'>(seed ? 'open' : 'idle');
  const plannerTrigger = useRef<HTMLButtonElement>(null);
  const caseAccess = !!(result.data?.dashboard.enabled && result.data.dashboard.quote_enabled);
  const cases = useAsync(() => caseAccess ? listRideRouteCases() : Promise.resolve([]), JSON.stringify([id, userId, caseAccess]));
  const [replacement, setReplacement] = useState<string | null>(null);
  // Which of the caller's open standalone legs carry a dependent: read again only when that set changes.
  // A failure here hides the watch on this page; it stays available in Grupos.
  const openLegs = (result.data?.dashboard.rides ?? []).filter(ride => ride.passenger_id === userId && !ride.booking_id)
    .flatMap(ride => ride.legs).filter(leg => !['completed', 'cancelled'].includes(leg.status)).map(leg => leg.id).join();
  const carried = useAsync(() => openLegs ? parties.dependentLegs() : Promise.resolve<Record<string, string>>({}), userId + ':' + openLegs);
  const reload = result.reload;
  const enabled = result.data?.dashboard.enabled;
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => { if (document.visibilityState === 'visible') reload(); };
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [enabled, reload]);
  if (!result.data && result.loading) return <PageStatus />;
  if (!result.data) return <div className="mx-auto max-w-3xl space-y-3 px-4 py-8"><ErrorAlert error={result.error} /><button type="button" onClick={result.reload} className={secondary}>Tentar novamente</button></div>;
  const { dashboard, booking, loaded } = result.data;
  const linked = !!id;
  const canQuote = !linked || (booking?.role && booking.origin === 'platform' &&
    ['accepted', 'paid', 'in_progress'].includes(booking.status) && !dashboard.rides.some(ride => ride.booking_id === id));
  const routesFor = (bookingId: string | null) => (cases.data ?? []).filter(r =>
    r.booking_id === bookingId && r.can_quote && r.status === 'verified' && r.valid_until && Date.parse(r.valid_until) > loaded
  );
  const quotes = dashboard.quotes.filter(quote => !linked || quote.booking_id === id);
  const rides = dashboard.rides.filter(ride => ride.in_my_journeys && (!linked || ride.booking_id === id));
  // Prioritize the rider's boarded or approaching leg over any later reservation.
  const currentLeg = linked ? undefined : rides.filter(ride => ride.passenger_id === userId)
    .flatMap(ride => ride.legs).filter(leg => activeStages.includes(leg.status))
    .sort((a, b) => activeStages.indexOf(a.status) - activeStages.indexOf(b.status)
      || (a.pickup_at ?? '').localeCompare(b.pickup_at ?? '') || a.seq - b.seq)[0];
  const showWelcome = !linked && !currentLeg && (!dashboard.enabled || !dashboard.quote_enabled);
  const showPlanner = dashboard.enabled && dashboard.quote_enabled && canQuote;
  const showRouteCases = caseAccess && (canQuote || rides.some(ride => ride.legs.some(leg => leg.can_requote)));
  return <>
    {showWelcome && <Suspense fallback={<PageStatus />}><RideWelcome signedIn /></Suspense>}
    <section className="mx-auto max-w-5xl space-y-6 px-4 py-7 text-slate-900 sm:px-8 sm:py-10">
    {id && <Link to={`/atendimentos/${id}`} className="text-primary underline">Voltar ao atendimento</Link>}
    <header className="space-y-2">
      {!showWelcome && <h1 className="flex flex-wrap items-center gap-3 text-3xl font-extrabold tracking-tight sm:text-4xl"><CarFront aria-hidden="true" className="text-primary" />{linked ? 'Transporte do profissional' : 'Corridas'}</h1>}
      {linked && <p>A mobilidade é opcional. Se houver outra forma de chegar, o atendimento pode seguir com o trajeto combinado.</p>}
      {dashboard.enabled && dashboard.simulation && <p role="status" className="rounded-xl bg-amber-50 p-3 font-semibold text-amber-900">Ambiente de ensaio. Reservas e valores são simulados. Use pontos públicos e contas de teste.</p>}
    </header>
    <ErrorAlert error={result.error} />
    {currentLeg && <section aria-label="Viagem atual" className="overflow-hidden rounded-3xl border border-slate-200 bg-slate-950 text-white">
      <div className="space-y-4 p-5 sm:p-7">
        <p className="flex items-center gap-2 text-sm font-semibold text-slate-200"><CarFront size={18} aria-hidden="true" />Viagem atual</p>
        <h2 className="text-3xl font-bold tracking-tight">{currentLeg.dispatch_state === 'no_driver' ? 'Busca encerrada' : statusNames[currentLeg.status] ?? currentLeg.status}</h2>
        <div className="space-y-2 text-base font-medium">
          <p className="flex items-center gap-3"><LocateFixed size={16} aria-hidden="true" className="shrink-0 text-blue-300" /><span><span className="sr-only">Embarque: </span>{currentLeg.origin}</span></p>
          <p className="flex items-center gap-3"><MapPin size={16} aria-hidden="true" className="shrink-0 text-blue-300" /><span><span className="sr-only">Destino: </span>{currentLeg.destination}</span></p>
        </div>
        <button type="button" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 font-semibold text-slate-950"
          onClick={() => document.getElementById('trecho-' + currentLeg.id)?.focus()}>Acompanhar viagem <ArrowDown size={16} aria-hidden="true" /></button>
      </div>
      {!result.error && <PassengerRouteMap leg={currentLeg} revision={loaded} />}
    </section>}
    {!linked && showPlanner && <div className={currentLeg ? '' : 'grid overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]'}>
      {!currentLeg && <div className="min-w-0 bg-slate-50 p-3 sm:p-4 lg:col-start-2 lg:row-start-1">
        <Suspense fallback={<p role="status" className="grid h-64 place-items-center">Carregando mapa…</p>}>
          <LocalRideMap label="Mapa de referência da região" points={[]} />
        </Suspense>
      </div>}
      <div className={currentLeg ? '' : 'flex min-w-0 flex-col justify-center gap-4 p-4 sm:p-6 lg:col-start-1 lg:row-start-1 lg:p-8'}>
        {!currentLeg && <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Planejar corrida</h2>}
        <button ref={plannerTrigger} type="button" aria-expanded={planner === 'open'} aria-controls="planejar-corrida"
          className="flex min-h-16 w-full items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-left hover:border-primary focus-visible:outline-primary"
          onClick={() => setPlanner(planner === 'open' ? 'closed' : 'open')}>
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-slate-900 text-white"><Search size={20} aria-hidden="true" /></span>
          <span className="flex-1 text-xl font-bold tracking-tight">Para onde?</span>
          <ChevronDown size={20} aria-hidden="true" className={planner === 'open' ? 'rotate-180' : ''} />
        </button>
      </div>
    </div>}
    {(showPlanner || showRouteCases) && <div id="planejar-corrida" hidden={!linked && !!showPlanner && planner !== 'open'} className="space-y-4">
      {showRouteCases && (linked || planner !== 'idle' || !showPlanner) && <>
        <RouteCases bookingId={id} areas={dashboard.areas} initialDestination={seed} isServiceClient={booking?.role === 'client'} onChange={cases.reload} />
        <ErrorAlert error={cases.error} />
      </>}
      {showPlanner && (linked || planner !== 'idle') && <QuoteForm passengerCanRequestAccess={!id || booking?.role === 'provider'} requiresRoute={!dashboard.simulation} areas={dashboard.areas} bookingId={id} nextBookings={laterBookings.data} routes={routesFor(id)} extras={dashboard.extra_options} onQuoted={() => {
        setPlanner('idle');
        setSeed('');
        setNotice('Cotação registrada. Confira os trechos e os pagadores abaixo.');
        plannerTrigger.current?.focus();
        result.reload();
      }} />}
    </div>}
    {(linked || currentLeg) && (!dashboard.enabled || !dashboard.quote_enabled) && <p>Novas cotações estão indisponíveis neste ambiente.</p>}
    {dashboard.enabled && !dashboard.dispatch_enabled && <p>Reservas e chamadas de motoristas estão desativadas.</p>}
    {dashboard.enabled && !canQuote && <p>Este atendimento não permite uma nova solicitação de transporte.</p>}
    {notice && <p role="status">{notice}</p>}
    <RideOrderPayments mode="inbox" />
    {dashboard.enabled && <PassengerRideUpdates revision={loaded} />}
    {quotes.length > 0 && <section className="space-y-3"><h2 className="text-lg font-semibold">Cotações</h2>{quotes.map(quote => <QuoteCard key={quote.id} quote={quote} now={loaded} servicePrice={booking?.price_cents} canRequest={dashboard.enabled && dashboard.dispatch_enabled} onChange={result.reload} />)}</section>}
    {!linked && dashboard.enabled && <Suspense fallback={null}><SentRiderInvites level={2} /></Suspense>}
    {rides.length > 0 && <section className="space-y-3"><h2 className="text-lg font-semibold">Viagens</h2>{rides.map(ride => <article key={ride.id} className="space-y-3 rounded-2xl border border-gray-200 bg-white p-5">
      <h3 className="font-semibold">{ride.booking_id ? 'Viagem vinculada ao atendimento' : 'Corrida avulsa'}</h3>
      {ride.booking_id && <Link className="text-sm text-primary underline" to={`/atendimentos/${ride.booking_id}`}>Ver atendimento</Link>}
      <ol className="space-y-4">{ride.legs.map(leg => <JourneyLeg key={leg.id} leg={leg} scheduled={!!ride.scheduled_at} passenger={ride.passenger_id===userId} dependent={carried.data?.[leg.id]} areas={dashboard.areas} canCancel={leg.can_cancel} simulation={dashboard.simulation} onChange={result.reload} />)}</ol>
      {dashboard.quote_enabled && ride.legs.filter(leg => leg.status === 'cancelled' && leg.can_requote).map(leg => <div key={leg.id}>
        {replacement === leg.id ? <>
          <QuoteForm passengerCanRequestAccess={!id || booking?.role === 'provider'} requiresRoute={!dashboard.simulation} areas={dashboard.areas} bookingId={ride.booking_id} nextBookings={ride.booking_id === id ? laterBookings.data : undefined} routes={routesFor(ride.booking_id)} extras={dashboard.extra_options} replaces={leg.id} onQuoted={() => { setReplacement(null); setNotice('Nova cotação registrada. Confira o preço e autorize o novo trecho.'); reload(); }} />
          <button className="mt-2 underline" onClick={() => setReplacement(null)}>Fechar nova cotação</button>
        </> : <button className={secondary} onClick={() => setReplacement(leg.id)}>Recotar trecho cancelado {leg.seq}</button>}
      </div>)}
    </article>)}</section>}
    <div className="flex flex-wrap items-center gap-4"><button type="button" onClick={result.reload} disabled={result.loading} className={secondary}>Atualizar corridas</button>
    <Link className="text-primary underline" to="/corridas/motorista">Área do motorista</Link>
    {!showWelcome && <Link className="text-primary underline" to="/corridas/modalidades">Modalidades e disponibilidade</Link>}</div>
    <nav aria-label="Quem viaja e quem paga" className="flex flex-wrap gap-4">
      <Link className="text-primary underline" to="/corridas/grupos">Família, acompanhante e dependentes</Link>
      <Link className="text-primary underline" to="/corridas/empresa">Empresa</Link>
      <Link className="text-primary underline" to="/corridas/frota">Frota</Link>
    </nav>
    </section>
  </>;
}

export default function Corridas() {
  const auth = useAuth();
  const { id } = useParams();
  const [query] = useSearchParams();
  if (!backendEnabled || auth.mode !== 'backend') return <Suspense fallback={<PageStatus />}><Ensaio /></Suspense>;
  // Search text for a standalone ride only: the demo and a booking's transport ignore it.
  const destination = id ? '' : cleanRideDestination(query.get(RIDE_DESTINATION_PARAM));
  // The visitor page does not show the text; its sign-in link brings it back here after the login.
  if (!id && !auth.loading && !auth.isAuthenticated) return <Suspense fallback={<PageStatus />}><RideWelcome rideDestination={destination} /></Suspense>;
  return <RequireSession><RideDisplayMode/><PassengerArea key={JSON.stringify([auth.authUser?.id, id])} id={id ?? null} userId={auth.authUser?.id ?? ''}
    destination={destination} /></RequireSession>;
}
