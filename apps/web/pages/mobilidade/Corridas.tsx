import { RideDisplayMode } from '../../components/mobility/safety/common';
import {PassengerRideUpdates} from '../../components/mobility/PassengerRideUpdates';
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowDown, Building2, CarFront, LocateFixed, MapPin, Route, Search, Truck, UserRound, Users } from 'lucide-react';
import ErrorAlert from '../../components/ErrorAlert';
import PageStatus from '../../components/PageStatus';
import RequireSession from '../../components/RequireSession';
import { RouteCases } from '../../components/mobility/RouteCases';
import Button from '../../components/ui/Button';
import Loading from '../../components/ui/Loading';
import Field from '../../components/ui/Field';
import { inputClass } from '../../components/ui/classes';
import { listRideRouteCases } from '../../services/rideRoutes';
import { RideOrderPayments } from '../../components/mobility/RideOrderPayments';
import { useAuth } from '../../contexts/AuthContext';
import { trackStep } from '../../lib/journey';
import { cleanRideDestination, RIDE_DESTINATION_MAX, RIDE_DESTINATION_PARAM } from '../../lib/rideEntry';
import { readRideDraft, releaseRideDraft, type RideDraft } from '../../lib/rideDraft';
import type { PlannedRide } from '../../components/mobility/DirectRideRequest';
import { backendEnabled } from '../../lib/supabase';
import { useAsync } from '../../lib/useAsync';
import { pageTitle, useDocumentTitle } from '../../lib/useDocumentTitle';
import { useJourney } from '../../lib/useJourney';
import { useRideNetwork } from '../../lib/useRideNetwork';
import { getBooking, listMyBookings } from '../../services/bookings';
import { parties } from '../../services/rideParties';
import { rideNetworkOpen } from '../../services/rideInterest';
import { getRideDashboard } from '../../services/rides';
import RideLoading from '../../components/mobility/screen/RideLoading';
import RideNoNetwork from '../../components/mobility/screen/RideNoNetwork';
import JourneyLeg from './JourneyLeg';
import RideMapOnDemand from '../../components/mobility/RideMapOnDemand';
import PassengerRouteMap from './PassengerRouteMap';
import QuoteCard from './QuoteCard';
import { activeStages, secondary, statusNames } from './rideLabels';
import { APP_TIME_ZONE } from '../../lib/timezone';

// The guided request (trajectory, when and how, price) and the quote form of a cancelled leg load when asked for.
const RideRequestFlow = lazy(() => import('./RideRequestFlow'));
const QuoteForm = lazy(() => import('./QuoteForm'));
const loadingForm = <p role="status">Carregando o pedido…</p>;

const Ensaio = lazy(() => import('./Ensaio'));
// The passenger chooses points once and decides where to continue.
const DirectRideRequest = lazy(() => import('../../components/mobility/DirectRideRequest'));
// Plan CP-01: the single ride screen, only where `ui_journeys.corrida` shows the new screen on this device.
const RideScreen = lazy(() => import('./RideScreen'));

// Stage 5 (who rides and who pays): the invites already sent load only where they are listed.
const SentRiderInvites = lazy(() => import('../../components/mobility/parties/InviteRider').then(m => ({ default: m.SentRiderInvites })));
// Link card of the destinations at the foot of the page: the look of the shared secondary button, aligned to the start.
const linkCard = 'flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-50 max-sm:min-h-11';

function PassengerArea({ id, userId, destination = '', resumed, planned }: {
  id: string | null; userId: string; destination?: string; resumed?: RideDraft;
  /** Points already priced on the single ride screen (plan CP-04): the request opens with them. */
  planned?: PlannedRide;
}) {
  const [transfer, setTransfer] = useState<PlannedRide | undefined>(planned);
  const [useMap, setUseMap] = useState(!!resumed);
  const [tripNumber, setTripNumber] = useState(0);
  const [planNumber, setPlanNumber] = useState(planned ? 1 : 0);
  const entry = useRef<HTMLDivElement>(null);
  // The destination of the Home's ride entry is used once: it seeds the first planner and leaves the address,
  // so a reload, the back button or the planner reopened after a quote do not bring the old text back.
  const [seed, setSeed] = useState(destination);
  // "Para onde?": the text typed at the top of the page. Sending it puts it in the destination search of the
  // request (step 1) and moves the focus there; `asked` counts the sendings, so the same text can be sent again.
  const [where, setWhere] = useState(destination);
  const [asked, setAsked] = useState(0);
  const whereField = useRef<HTMLInputElement>(null);
  // The quote just created: once the list shows it, the focus and the view go to its card.
  const quoted = useRef<string | null>(null);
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
      .map(b => ({ id: b.id, label: b.when!.start.toLocaleString('pt-BR', { timeZone: APP_TIME_ZONE }) + ' · ' + b.occupation_slug }));
  }, JSON.stringify([provider, id, userId]));
  const [notice, setNotice] = useState('');
  // A destination typed in the Home's ride entry opens the planner; it only shows where the planner is available.
  const [planner, setPlanner] = useState<'idle' | 'open' | 'closed'>(seed || planned ? 'open' : 'idle');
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
  const loadedAt = result.data?.loaded;
  const reading = result.loading;
  useEffect(() => {
    // Runs when the dashboard read after the quote settles; a quote this page does not list, or a read that
    // failed, keeps the focus where it is, and a later refresh never moves it.
    if (reading) return;
    const card = quoted.current && document.getElementById('cotacao-' + quoted.current);
    quoted.current = null;
    if (!card) return;
    card.focus();
    card.scrollIntoView?.({ block: 'start' });
  }, [loadedAt, reading]);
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
  const showPlanner = dashboard.enabled && dashboard.quote_enabled && !!canQuote;
  const shared = !linked && showPlanner && useMap;
  const unavailable = !linked && !currentLeg && !showPlanner;
  const networkOpen = showPlanner && planner === 'open' && (!shared || planNumber > 0);
  const showRouteCases = caseAccess && (canQuote || rides.some(ride => ride.legs.some(leg => leg.can_requote)));
  const askWhere = (event: FormEvent) => {
    event.preventDefault();
    const text = cleanRideDestination(where);
    setPlanner('open');
    // A request that was closed comes back as it was left when the text is empty or the one already sent:
    // only a new text starts the destination search again.
    if (planner === 'closed' && (!text || text === seed)) return;
    setWhere(text);
    setSeed(text);
    setAsked(n => n + 1);
  };
  const openNetwork = (trip?: PlannedRide) => {
    if (!planNumber || transfer?.origin !== trip?.origin || transfer?.destination !== trip?.destination ||
        transfer?.instruction !== trip?.instruction) {
      setTransfer(trip);
      setSeed('');
      setPlanNumber(n => n + 1);
    }
    setPlanner('open');
  };
  const afterQuote = (quote: string, message: string) => {
    quoted.current = quote;
    setNotice(message);
    reload();
  };
  return <>
    <section className={shared ? 'space-y-4 text-slate-900' : 'mx-auto max-w-5xl space-y-6 px-4 py-7 text-slate-900 sm:px-8 sm:py-10'}>
    {id && <Link to={`/atendimentos/${id}`} className="text-primary underline">Voltar ao atendimento</Link>}
    <header className={shared && !currentLeg && !dashboard.simulation ? 'sr-only' : 'space-y-2'}>
      <h1 className="flex flex-wrap items-center gap-3 text-3xl font-extrabold tracking-tight sm:text-4xl"><CarFront aria-hidden="true" className="text-primary" />{linked ? 'Transporte do profissional' : 'Corridas'}</h1>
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
    {unavailable && <RideNoNetwork guest={false} />}
    {shared && <div ref={entry} tabIndex={-1} hidden={networkOpen}>
      <Suspense fallback={loadingForm}>
        <DirectRideRequest key={tripNumber} initial={tripNumber ? undefined : resumed} destination={seed}
          onPlan={openNetwork} />
      </Suspense>
    </div>}
    <div className={shared ? 'mx-auto max-w-5xl space-y-6 px-4 pb-8 sm:px-8' : 'space-y-6'}>
    {!linked && showPlanner && !shared && <div className={currentLeg ? '' : 'grid overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]'}>
      {!currentLeg && <div className="min-w-0 bg-slate-50 p-3 sm:p-4 lg:col-start-2 lg:row-start-1">
        <RideMapOnDemand label="Mapa de referência da região" points={[]} />
      </div>}
      <div className={currentLeg ? '' : 'flex min-w-0 flex-col justify-center gap-4 p-4 sm:p-6 lg:col-start-1 lg:row-start-1 lg:p-8'}>
        {!currentLeg && <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Planejar corrida</h2>}
        <form onSubmit={askWhere} className="space-y-2">
          <Field id="corrida-para-onde" label="Para onde?">
            <input ref={whereField} id="corrida-para-onde" type="text" maxLength={RIDE_DESTINATION_MAX} autoComplete="off" placeholder="Endereço ou ponto de destino"
              className={inputClass} value={where} onChange={event => setWhere(event.target.value)} />
          </Field>
          <Button type="submit"><Search size={18} aria-hidden="true" /> Buscar destino</Button>
        </form>
        <button type="button" className={secondary} onClick={() => { setSeed(where); setUseMap(true); }}>Escolher pontos no mapa</button>
      </div>
    </div>}
    {(showPlanner || showRouteCases) && <div id="planejar-corrida" hidden={!linked && !!showPlanner && !networkOpen} className="space-y-4">
      {showRouteCases && !showPlanner && <RouteCases bookingId={id} areas={dashboard.areas} isServiceClient={booking?.role === 'client'} onChange={cases.reload} />}
      {showPlanner && (linked || (planner !== 'idle' && (!shared || planNumber > 0))) && <Suspense fallback={loadingForm}>
        <RideRequestFlow key={planNumber} initialPoints={transfer} initialInstruction={transfer?.instruction}
          passengerCanRequestAccess={!id || booking?.role === 'provider'} requiresRoute={!dashboard.simulation} areas={dashboard.areas} bookingId={id} nextBookings={laterBookings.data}
          routes={routesFor(id)} routesLoading={cases.loading} onRoutesChange={cases.reload} isServiceClient={booking?.role === 'client'} extras={dashboard.extra_options}
          destination={seed} destinationToken={asked} onClose={linked ? undefined : () => {
            setPlanner('closed');
            if (shared) requestAnimationFrame(() => entry.current?.focus());
            else whereField.current?.focus();
          }}
          onQuoted={quote => {
            setPlanner('idle');
            setTransfer(undefined);
            setTripNumber(n => n + 1);
            setSeed('');
            setWhere('');
            // The focus waits on the field that stays on the page until the new quote is listed.
            whereField.current?.focus();
            afterQuote(quote, 'Cotação registrada. Confira os trechos e os pagadores abaixo.');
          }} />
      </Suspense>}
      {showRouteCases && <ErrorAlert error={cases.error} />}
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
        {replacement === leg.id ? <Suspense fallback={loadingForm}>
          <QuoteForm passengerCanRequestAccess={!id || booking?.role === 'provider'} requiresRoute={!dashboard.simulation} areas={dashboard.areas} bookingId={ride.booking_id} nextBookings={ride.booking_id === id ? laterBookings.data : undefined} routes={routesFor(ride.booking_id)} extras={dashboard.extra_options} replaces={leg.id} onQuoted={quote => { setReplacement(null); afterQuote(quote, 'Nova cotação registrada. Confira o preço e autorize o novo trecho.'); }} />
          <button className="mt-2 underline" onClick={() => setReplacement(null)}>Fechar nova cotação</button>
        </Suspense> : <button className={secondary} onClick={() => setReplacement(leg.id)}>Recotar trecho cancelado {leg.seq}</button>}
      </div>)}
    </article>)}</section>}
    <button type="button" onClick={result.reload} disabled={result.loading} className={secondary}>Atualizar corridas</button>
    {!unavailable && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Link className={linkCard} to="/corridas/motorista"><UserRound size={18} aria-hidden="true" className="shrink-0 text-primary" />Área do motorista</Link>
      <Link className={linkCard} to="/corridas/modalidades"><Route size={18} aria-hidden="true" className="shrink-0 text-primary" />Modalidades e disponibilidade</Link>
    </div>}
    {!unavailable && <nav aria-label="Quem viaja e quem paga" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <Link className={linkCard} to="/corridas/grupos"><Users size={18} aria-hidden="true" className="shrink-0 text-primary" />Família, acompanhante e dependentes</Link>
      <Link className={linkCard} to="/corridas/empresa"><Building2 size={18} aria-hidden="true" className="shrink-0 text-primary" />Empresa</Link>
      <Link className={linkCard} to="/corridas/frota"><Truck size={18} aria-hidden="true" className="shrink-0 text-primary" />Frota</Link>
    </nav>}
    </div>
    </section>
  </>;
}

interface EntryProps { guest: boolean; offlineDemo: boolean; userId: string; destination: string; draft?: RideDraft }

/**
 * The single ride screen behind one reading of the network (DD235): a visitor learns that it is closed before any address
 * is asked, and a server that does not answer is said to be so, never shown as an open form.
 */
function SimpleRide({ guest, offlineDemo, userId, destination, draft }: EntryProps) {
  const network = useRideNetwork();
  if (guest && !network.open) return <>
    <h1 className="sr-only">Sua corrida</h1>
    {network.loading || network.failed
      ? <div className="mx-auto max-w-xl px-4 py-8"><RideLoading failed={network.failed} onRetry={network.retry} /></div>
      : <RideNoNetwork guest />}
  </>;
  const screen = <Suspense fallback={<div className="mx-auto max-w-xl px-4 py-8"><Loading lines={2} /></div>}>
    <RideScreen guest={guest} offlineDemo={offlineDemo} userId={userId} network={network} destination={destination} resumed={draft}
      legacy={trip => <PassengerArea id={null} userId={userId} destination={trip ? '' : destination} resumed={trip ?? draft}
        planned={trip?.origin && trip.destination ? { origin: trip.origin, destination: trip.destination, instruction: trip.instruction } : undefined} />} />
  </Suspense>;
  return guest || offlineDemo ? screen : <RequireSession>{screen}</RequireSession>;
}

/** The visitor's page of before (`?ui=antiga`). There a failed reading keeps the form open: the answer comes after signing in. */
function OldVisitorRide({ guest, offlineDemo, destination, draft }: Omit<EntryProps, 'userId'>) {
  const network = useAsync(() => guest ? rideNetworkOpen().catch(() => true) : Promise.resolve(true), 'rede' + guest);
  if (guest && network.data === undefined && !network.error) return <PageStatus />;
  if (guest && network.data === false) return <>
    <h1 className="sr-only">Sua corrida</h1>
    <RideNoNetwork guest />
  </>;
  return <Suspense fallback={<PageStatus />}>
    <h1 className="sr-only">Sua corrida</h1>
    <DirectRideRequest guest={guest} offlineDemo={offlineDemo} initial={draft} destination={destination} />
  </Suspense>;
}

function RideEntry({ guest, offlineDemo, id, userId }: {
  guest: boolean; offlineDemo: boolean; id: string | null; userId: string;
}) {
  const [query, setQuery] = useSearchParams();
  const journey = useJourney('corrida');
  const handle = id ? null : query.get('retomar');
  const [draft] = useState(() => readRideDraft(handle));
  const [destination] = useState(() => id ? '' : cleanRideDestination(query.get(RIDE_DESTINATION_PARAM)));
  useEffect(() => {
    if (id || (!query.has(RIDE_DESTINATION_PARAM) && !handle)) return;
    releaseRideDraft(handle);
    setQuery(current => {
      const next = new URLSearchParams(current);
      next.delete(RIDE_DESTINATION_PARAM);
      next.delete('retomar');
      return next;
    }, { replace: true });
  }, [id, query, handle, setQuery]);
  // A professional's transport to a booking (with `id`) keeps the current page.
  if (journey.isNew && !id) return <SimpleRide guest={guest} offlineDemo={offlineDemo} userId={userId} destination={destination} draft={draft} />;
  if (guest || offlineDemo) return <OldVisitorRide guest={guest} offlineDemo={offlineDemo} destination={destination} draft={draft} />;
  return <RequireSession>
    <PassengerArea id={id} userId={userId} destination={destination} resumed={draft} />
    <RideDisplayMode />
  </RequireSession>;
}

export default function Corridas() {
  useDocumentTitle(pageTitle('Corrida'));
  const auth = useAuth();
  const { id } = useParams();
  const [query] = useSearchParams();
  const offlineDemo = !backendEnabled || auth.mode !== 'backend';
  // FD-01: the ride journey starts when the ride screen opens with a backend, before any early return
  const measuring = !offlineDemo && !id && !auth.loading;
  useEffect(() => {
    if (measuring) trackStep('corrida', 'jornada', 'start', { hasAccount: auth.isAuthenticated });
    // once per visit; signing in on the way does not start a new journey
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [measuring]);
  if ((!id && query.get('exemplo') === '1') || (id && offlineDemo)) return <Suspense fallback={<PageStatus />}>
    <Link to="/corridas" className={secondary}>Voltar às corridas</Link>
    <Ensaio />
  </Suspense>;
  if (!offlineDemo && auth.loading) return <PageStatus />;
  const guest = !id && !offlineDemo && !auth.isAuthenticated;
  const userId = auth.authUser?.id ?? '';
  return <RideEntry key={JSON.stringify([userId, id, guest, offlineDemo])} guest={guest}
    offlineDemo={offlineDemo} userId={userId} id={id ?? null} />;
}
