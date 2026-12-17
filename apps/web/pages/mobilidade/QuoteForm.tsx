import {RideClassChoices} from '../../components/mobility/RideClassChoices';
import { MeasuredRoutePicker } from '../../components/mobility/MeasuredRoutePicker';
import type { MeasuredRoute } from '../../lib/rideRouteLabel';
import {chooseRideClass} from '../../services/rideLocalMap';
import { lazy, Suspense, useRef, useState, type FormEvent } from 'react';
import ErrorAlert from '../../components/ErrorAlert';
import { formatCents } from '../../lib/money';
import { saoPauloDateTime } from '../../lib/timezone';
import { fundingProblem, quoteRideFor, SELF_FUNDING, type Funding } from '../../services/rideParties';
import { isRideRefusal, rideMarket, type Assistance } from '../../services/rideMarket';
import { quoteRide, type RideLegInput, type RidePayer } from '../../services/rides';
import { inputClass } from '../../components/ui/classes';

// "Quem viaja e quem paga" (O17 stage 5): loaded apart, and it draws nothing for an account that
// has no group, companion, company program or dependent.
const FundingChoice = lazy(() => import('../../components/mobility/parties/FundingChoice'));
// Assistance on a measured route (O17 stage 6, PAR-602): what is available in the window, from the server.
const AccessOptions = lazy(() => import('../../components/mobility/modes/AccessOptions').then(m => ({ default: m.AccessOptions })));
// Other ride apps beside the WorkEasy network: loaded only where the server turned the list on.
const ExternalRideApps = lazy(() => import('../../components/mobility/ExternalRideApps'));
const NO_VEHICLE = 'Não há veículo e motorista compatíveis com esta assistência neste trajeto e horário. Nenhuma cotação foi criada.';

const field = `block mt-1 ${inputClass} text-gray-900`;

interface ExtraOption { code: string; label: string; cents: number; }
function ExtraChoices({ options, selected, onChange, label }: {
  options: ExtraOption[]; selected: string[]; onChange: (v: string[]) => void; label: string;
}) {
  if (!options.length) return null;
  return <fieldset><legend>{label}</legend>{options.map(extra => <label key={extra.code} className="mr-4 inline-flex items-center gap-2">
    <input type="checkbox" checked={selected.includes(extra.code)} onChange={e => onChange(e.target.checked ? [...selected, extra.code] : selected.filter(code => code !== extra.code))} />
    {extra.label} · {formatCents(extra.cents)}
  </label>)}</fieldset>;
}
// In the guided flow the route of another leg is measured in step 1, keeping the route already chosen.
const NO_NEXT_ROUTE = 'Para medir o trajeto deste trecho, use “Alterar trajeto” na etapa 1 e mantenha o trajeto escolhido. A operação também pode medir o trajeto.';
const NO_ROUTE = 'Confirme os pontos e calcule o percurso para cotar este trecho. A operação também pode medir o trajeto.';
interface Props {
  passengerCanRequestAccess?: boolean;
  areas: string[];
  bookingId: string | null;
  replaces?: string;
  requiresRoute?: boolean;
  routes?: MeasuredRoute[];
  /**
   * The guided request flow chooses the route of the first leg in its own step and hands it here ('' for none).
   * The form then draws no card, title or route list of its own for that leg.
   */
  route?: string;
  nextBookings?: { id: string; label: string }[];
  extras?: ExtraOption[];
  /**
   * The server lists other ride apps (dashboard.external_apps): with a route chosen for the first leg the other apps
   * come below the classes, and while that list has an app the classes get the heading "Rede WorkEasy". Off, nothing
   * is drawn and nothing is asked.
   */
  externalApps?: boolean;
  onQuoted: (id: string) => void;
}

function toInstant(value: string): string | null {
  const [day, time] = value.split('T');
  return saoPauloDateTime(day, time)?.toISOString() ?? null;
}

export default function QuoteForm({ areas, bookingId, passengerCanRequestAccess = !bookingId, replaces, routes = [], route, nextBookings = [], extras = [], requiresRoute = false, externalApps = false, onQuoted }: Props) {
  const [assistance,setAssistance]=useState<'none' | Assistance>('none');
  // The route whose list of other apps has at least one app: only then is the own network titled.
  const [othersFor, setOthersFor] = useState<string | null>(null);
  const [nextOthersFor, setNextOthersFor] = useState<string | null>(null);
  const [companion, setCompanion] = useState(false);
  // The server refused the assistance for lack of a compatible vehicle: say so, never promise one.
  const [refused, setRefused] = useState(false);
  // Another payer, a company program or a dependent only apply to a standalone ride of the caller.
  const fundable = !bookingId && !replaces;
  const [funding, setFunding] = useState<Funding>(SELF_FUNDING);
  const funded = fundable && funding.kind !== 'self';
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [scheduled, setScheduled] = useState(Boolean(bookingId));
  const [departure, setDeparture] = useState('');
  const [anotherLeg, setAnotherLeg] = useState(false);
  const [nextPlace, setNextPlace] = useState('');
  const [nextTime, setNextTime] = useState('');
  const [firstPayer, setFirstPayer] = useState<RidePayer>(bookingId ? 'client' : 'passenger');
  const [nextPayer, setNextPayer] = useState<RidePayer>(bookingId ? 'client' : 'passenger');
  const [ownRouteId, setRouteId] = useState('');
  const embedded = route !== undefined;
  const routeId = route ?? ownRouteId;
  const [nextRouteId, setNextRouteId] = useState('');
  const [nextBooking, setNextBooking] = useState('');
  const [classes,setClasses]=useState<Record<string,string>>({});
  const [firstExtras, setFirstExtras] = useState<string[]>([]);
  const [nextExtras, setNextExtras] = useState<string[]>([]);
  const measured = routes.find(r => r.id === routeId);
  const measuredNext = routes.find(r => r.id === nextRouteId);
  const [validation, setValidation] = useState('');
  const [failure, setFailure] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const request = useRef<{ payload: string; key: string } | null>(null);
  const sending = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (sending.current) return;
    setFailure(null);
    const first = scheduled ? toInstant(departure) : null;
    const next = anotherLeg ? toInstant(nextTime) : null;
    const now = Date.now();
    const last = now + 30 * 24 * 60 * 60 * 1000;
    const from = measured?.origin_area ?? origin;
    const to = measured?.destination_area ?? destination;
    const onward = measuredNext?.destination_area ?? nextPlace;
    if ((routeId && !measured) || (anotherLeg && nextRouteId && !measuredNext)) {
      setValidation('A medição perdeu a validade. Escolha outra rota.');
      return;
    }
    if (requiresRoute && (!measured || (anotherLeg && !measuredNext))) {
      setValidation('É preciso selecionar uma medição da operação para cada trecho.');
      return;
    }
    if (!from || !to || (!measured && from === to) || (anotherLeg && (!onward || (!measuredNext && to === onward) || (measuredNext && measuredNext.origin_area !== to)))) {
      setValidation('Escolha pontos diferentes para o início e o fim de cada trecho.');
      return;
    }
    if ((scheduled && (!first || Date.parse(first) <= now || Date.parse(first) > last)) ||
        (anotherLeg && (!next || Date.parse(next) > last || Date.parse(next) <= (first ? Date.parse(first) : now)))) {
      setValidation('Escolha datas nos próximos 30 dias e marque o próximo trecho depois da ida, no horário de São Paulo.');
      return;
    }
    if (nextBooking && requiresRoute && (anotherLeg ? measuredNext : measured)?.service_endpoint !== 'origin') {
      setValidation('Para seguir a outro atendimento, selecione a medição que parte do endereço do atendimento atual.');
      return;
    }
    const blocked = funded ? fundingProblem(funding) : null;
    if (blocked) {
      setValidation(blocked);
      return;
    }
    const legs: RideLegInput[] = [{ origin: from, destination: to, payer: firstPayer }];
    if (measured) legs[0].route_id = measured.id;
    if (firstExtras.length) legs[0].extras = firstExtras;
    if (replaces) legs[0].replaces = replaces;
    if (first) legs[0].pickup_at = first;
    if (anotherLeg && next) {
      const second: RideLegInput = { origin: to, destination: onward, pickup_at: next, payer: nextPayer };
      if (measuredNext) second.route_id = measuredNext.id;
      if (nextExtras.length) second.extras = nextExtras;
      legs.push(second);
    }
    if (nextBooking && nextBookings.some(b => b.id === nextBooking)) legs[legs.length - 1].next_booking_id = nextBooking;
    const assisted = passengerCanRequestAccess && !funded && assistance !== 'none' ? assistance : null;
    const selectedClasses = legs.flatMap(leg => {
      const route = leg.route_id;
      if (!route || !classes[route]) return [];
      return [{ route, code: classes[route], departure: leg.pickup_at ?? null }];
    });
    const payload = JSON.stringify([bookingId, first, legs, assisted, assisted && companion, selectedClasses, funded ? funding : null]);
    if (request.current?.payload !== payload) request.current = { payload, key: crypto.randomUUID() };
    sending.current = true;
    setBusy(true);
    setValidation('');
    setRefused(false);
    try {
      for (const { route, code, departure } of selectedClasses) {
        await chooseRideClass(route, code, departure);
      }
      // The funded wrappers take neither a booking nor an assistance request, so they are offered only without them.
      // An assistance goes through the server door, which refuses without an equipped vehicle and keeps no quote.
      const quote = funded
        ? await quoteRideFor(funding, request.current.key, first, legs)
        : assisted
          ? await rideMarket.quoteAccessible(request.current.key, bookingId, first, legs, assisted, companion)
          : await quoteRide(request.current.key, bookingId, first, legs);
      request.current = null;
      onQuoted(quote.id);
    } catch (error) {
      if (isRideRefusal(error, 'ride_assistance_unavailable')) {
        // Nothing was created: a new attempt is a new request.
        request.current = null;
        setRefused(true);
      } else setFailure(error);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }

  // Under a step of the guided flow (h3) or under the form's own title (h2)
  const Section = embedded ? 'h4' : 'h3';
  const options = areas.map(area => <option key={area} value={area}>{area}</option>);
  const payers = <><option value="client">Cliente</option><option value="provider">Profissional</option></>;
  return (
    <form onSubmit={submit} className={embedded ? '' : 'space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6'}>
      {!embedded && <h2 className="text-xl font-bold tracking-tight">{bookingId ? 'Trajeto do profissional' : 'Cotar corrida'}</h2>}
      <fieldset disabled={busy} className="space-y-4">
        {!embedded && <MeasuredRoutePicker required={requiresRoute} routes={routes} value={routeId} onChange={setRouteId} label="Trajeto da ida" hint={NO_ROUTE} />}
        {!requiresRoute && !measured && <div className="grid gap-4 sm:grid-cols-2">
          <label>Ponto de origem<select className={field} required value={origin} onChange={e => setOrigin(e.target.value)}><option value="">Selecione</option>{options}</select></label>
          <label>Ponto de destino<select className={field} required value={destination} onChange={e => setDestination(e.target.value)}><option value="">Selecione</option>{options}</select></label>
        </div>}
        <label className="block">Saída
          <select className={field} value={scheduled ? 'scheduled' : 'now'} onChange={e => setScheduled(e.target.value === 'scheduled')}>
            <option value="now">Agora</option><option value="scheduled">Agendar</option>
          </select>
        </label>
        <p className="text-sm">Após o aceite, o pedido aguarda um motorista. Sem confirmação até dez minutos após a saída prevista, você poderá escolher outra janela.</p>
        {scheduled && <label className="block">Data e hora da ida (São Paulo)
          <input required className={field} type="datetime-local" value={departure} onChange={e => setDeparture(e.target.value)} />
        </label>}
        {fundable && <Suspense fallback={null}><FundingChoice value={funding} onChange={setFunding} disabled={busy} /></Suspense>}
        {funded && passengerCanRequestAccess && <p className="text-sm">A assistência no transporte ainda não acompanha corridas pagas por outra pessoa, pela empresa ou de um dependente. Se você precisa dela, cote no seu nome, em “Eu viajo e eu pago”.</p>}
        {passengerCanRequestAccess && !funded && (routeId
          ? <Suspense fallback={<p role="status">Consultando a assistência disponível…</p>}>
              <AccessOptions routeId={routeId} departure={scheduled && departure ? toInstant(departure) : null} value={assistance} companion={companion} refused={refused}
                onChange={(a, c) => { setAssistance(a); setCompanion(c); setRefused(false); }} />
            </Suspense>
          : <>
              <label className="block">Assistência no transporte <select className={field} value={assistance} onChange={e => { setAssistance(e.target.value as 'none' | Assistance); setCompanion(false); setRefused(false); }}>
                <option value="none">Sem assistência especial</option><option value="boarding">Ajuda para embarcar</option><option value="folding_equipment">Equipamento portátil ou dobrável</option>
                <option value="wheelchair_vehicle">Veículo adaptado para viajar na cadeira</option></select> Sem adicional. A cotação só sai com veículo e motorista compatíveis.</label>
              {refused && <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3">{NO_VEHICLE} Para combinar outra janela, fale com o plantão da WorkEasy. Com um trajeto medido, esta tela mostra o canal do plantão.</p>}
            </>)}
        {routeId && externalApps && othersFor === routeId && <Section className="font-semibold">Rede WorkEasy</Section>}
        {routeId && <RideClassChoices routeId={routeId} departure={scheduled && departure?toInstant(departure):null}
          selected={classes[routeId]??''} onSelect={v=>setClasses({...classes,[routeId]:v})}/>}
        {routeId && externalApps && <Suspense fallback={null}><ExternalRideApps routeId={routeId} level={embedded ? 4 : 3} onListed={setOthersFor} /></Suspense>}
        <ExtraChoices options={extras} selected={firstExtras} onChange={setFirstExtras} label="Adicionais da ida" />
        {bookingId && <label className="block">Quem paga a ida?<select className={field} value={firstPayer} onChange={e => setFirstPayer(e.target.value as RidePayer)}>{payers}</select></label>}
        {!replaces && <label className="flex items-center gap-2"><input type="checkbox" checked={anotherLeg} onChange={e => { setAnotherLeg(e.target.checked); if (e.target.checked) setNextPlace(measured?.origin_area ?? origin); }} /> Incluir retorno ou continuação</label>}
        {anotherLeg && <div className="space-y-4">
          <MeasuredRoutePicker required={requiresRoute} routes={routes.filter(r => r.origin_area === (measured?.destination_area ?? destination))} value={nextRouteId} onChange={setNextRouteId}
            label="Trajeto do próximo trecho" action="Usar um trajeto já medido no próximo trecho" hint={embedded ? NO_NEXT_ROUTE : NO_ROUTE} />
          {!requiresRoute && !measuredNext && <label className="block">Destino do próximo trecho<select className={field} required value={nextPlace} onChange={e => setNextPlace(e.target.value)}><option value="">Selecione</option>{options}</select></label>}
          {nextRouteId && externalApps && nextOthersFor === nextRouteId && <Section className="font-semibold">Rede WorkEasy</Section>}
          {nextRouteId && <RideClassChoices routeId={nextRouteId} departure={nextTime?toInstant(nextTime):null}
            selected={classes[nextRouteId]??''} onSelect={v=>setClasses({...classes,[nextRouteId]:v})}/>}
          {nextRouteId && externalApps && <Suspense fallback={null}><ExternalRideApps routeId={nextRouteId} level={embedded ? 4 : 3} onListed={setNextOthersFor} /></Suspense>}
          <ExtraChoices options={extras} selected={nextExtras} onChange={setNextExtras} label="Adicionais do próximo trecho" />
          <label className="block">Data e hora do próximo trecho (São Paulo)<input className={field} required type="datetime-local" value={nextTime} onChange={e => setNextTime(e.target.value)} /></label>
          {bookingId && <label className="block">Quem paga o próximo trecho?<select className={field} value={nextPayer} onChange={e => setNextPayer(e.target.value as RidePayer)}>{payers}</select></label>}
        </div>}
        {nextBookings.length > 0 && <label className="block">Atendimento seguinte do profissional
          <select className={field} value={nextBooking} onChange={e => setNextBooking(e.target.value)}>
            <option value="">Sem vínculo com outro atendimento</option>
            {nextBookings.map(b => <option key={b.id} value={b.id}>{b.label}</option>)}
          </select>
          <span className="text-sm text-gray-600">O último trecho leva ao compromisso escolhido. O segundo cliente não paga este deslocamento.</span>
        </label>}
        {embedded && <h3 className="text-lg font-semibold">3. Preço</h3>}
        {validation && <p role="alert" className="text-red-700">{validation}</p>}
        <ErrorAlert error={failure} />
        <button type="submit" className="min-h-12 w-full rounded-xl bg-primary px-5 py-3 font-bold text-white hover:bg-primary-strong disabled:opacity-50 sm:w-auto">{busy ? 'Cotando…' : 'Consultar preço'}</button>
      </fieldset>
    </form>
  );
}
