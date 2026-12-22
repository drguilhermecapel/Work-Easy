import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import ErrorAlert from '../ErrorAlert';
import { formatCents } from '../../lib/money';
import { APP_TIME_ZONE, saoPauloDateTime } from '../../lib/timezone';
import { amendmentState, decideAmendment, proposeAmendment } from '../../services/rideAmendments';
import { listRideRouteCases, type Draft, type RidePoint } from '../../services/rideRoutes';
import { useSafetyPoll } from './safety/state';
import { secondaryButton } from '../ui/classes';
const RidePointInput = lazy(async () => ({ default: (await import('./RidePointInput')).RidePointInput }));

type StopDraft = { id: string; point: Draft };
const blank = (): Draft => ({ label: '', lat: '', lng: '' });
const button = secondaryButton;
const statuses = { pending: 'Aguardando decisões', applied: 'Aplicada', declined: 'Recusada', superseded: 'Substituída', expired: 'Expirada' };
function point(value: Draft): RidePoint {
  const lat = Number(value.lat), lng = Number(value.lng);
  if (value.label.trim().length < 3 || !value.lat.trim() || !value.lng.trim() || !Number.isFinite(lat) ||
    !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error('Confira o endereço e o pino de cada parada e do destino.');
  return { label: value.label.trim(), lat, lng };
}
const dateTime = (iso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: APP_TIME_ZONE });

export function RideAmendmentPanel({ legId, legStatus, areas = [], onChanged, onAttention, pushed = 0 }: {
  legId: string; legStatus: string; areas?: string[]; onChanged: () => void;
  /** Told whether a revision awaits the viewer's decision, from the state this panel already reads. */
  onAttention?: (waiting: boolean) => void;
  /** Grows with each notice that arrives on the phone: the panel reads again at once (plan DM-05). */
  pushed?: number;
}) {
  const activeLeg = ['requested', 'accepted', 'arriving', 'boarded'].includes(legStatus);
  const [open, setOpen] = useState(false);
  const [{ online, connectionRevision }, setConnection] = useState(() => ({
    online: navigator.onLine, connectionRevision: 0,
  }));
  const [routeId, setRouteId] = useState('');
  const [fromDraft, setFrom] = useState<string | null>(null);
  const [toDraft, setTo] = useState<string | null>(null);
  const [dest, setDest] = useState<Draft>(blank);
  const [stops, setStops] = useState<StopDraft[]>([]);
  const [instruction, setInstruction] = useState('');
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState('');
  const intent = useRef<{ payload: string; key: string } | null>(null);
  const sending = useRef(false);
  useEffect(() => {
    const sync = () => {
      const connected = navigator.onLine;
      setConnection(previous => previous.online === connected
        ? previous
        : { online: connected, connectionRevision: previous.connectionRevision + 1 });
    };
    window.addEventListener('offline', sync);
    window.addEventListener('online', sync);
    return () => {
      window.removeEventListener('offline', sync);
      window.removeEventListener('online', sync);
    };
  }, []);
  const shouldRead = online && (open || activeLeg);
  const revision = useSafetyPoll(
    () => shouldRead ? amendmentState(legId) : Promise.resolve(null),
    JSON.stringify([legId, connectionRevision, shouldRead]),
  );
  const state = revision.data;
  const readAgain = revision.reload;
  useEffect(() => { if (pushed) readAgain(); }, [pushed, readAgain]);
  const awaitsMe = !!state?.changes.some(c => c.status === 'pending' && c.may_decide && !c.accepted_by_me);
  useEffect(() => {
    onAttention?.(awaitsMe);
    return () => onAttention?.(false);
  }, [awaitsMe, onAttention]);
  const canReadRoutes = online && open && state?.can_propose === true;
  const routeRead = useSafetyPoll(async () => {
    if (!canReadRoutes) return [];
    const cases = await listRideRouteCases();
    return cases.filter(c => c.can_quote && c.booking_id === null && c.status === 'verified');
  }, JSON.stringify([legId, connectionRevision, canReadRoutes]));
  const routes = routeRead.data ?? [];
  const from = fromDraft ?? state?.origin_area ?? '';
  const to = toDraft ?? state?.destination_area ?? '';
  const actionsDisabled = !online || !state || revision.loading || revision.error !== null || busy;

  async function action(work: () => Promise<void>) {
    if (actionsDisabled || sending.current) return;
    sending.current = true; setBusy(true); setError(null); setNotice('');
    try { await work(); onChanged(); } catch (err) { setError(err); } finally {
      revision.reload();
      routeRead.reload();
      sending.current = false;
      setBusy(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!state?.anchor) return;
    const anchor = state.anchor;
    await action(async () => {
      const [d,t] = time.split('T');
      const instant = time ? saoPauloDateTime(d,t) : null;
      if (time && (!instant || instant.getTime() <= Date.now())) throw new Error('Escolha um horário futuro de São Paulo.');
      const selected = routes.find(c => c.id === routeId);
      if (routeId && !selected) throw new Error('A medição perdeu a validade.');
      const data = { leg: legId, anchor, fromArea: from, toArea: to, stops: selected ? [] : stops.map(stop => point(stop.point)),
        destination: selected?.destination ?? point(dest), pickup: instant?.toISOString(), instruction };
      const payload = JSON.stringify([data, routeId]);
      if (intent.current?.payload !== payload) intent.current = { payload, key: crypto.randomUUID() };
      await proposeAmendment({ ...data, key: intent.current.key }, routeId || undefined);
      intent.current = null; setNotice('Confira a revisão antes de aceitar. A rota anterior continua válida até a última autorização.');
    });
  }
  const areaSelect = (label: string, value: string, onChange: (s: string) => void) => <label className="block">{label}
    <select className="ml-2 border p-2" required value={value} onChange={e => onChange(e.target.value)}>
      <option value="">Selecione a área</option>{areas.map(a => <option key={a}>{a}</option>)}
    </select></label>;
  return <section className="space-y-3">
    <button type="button" className={button} aria-expanded={open} onClick={() => setOpen(!open)}>Alterações do trecho</button>
    {!open && awaitsMe && <p role="status">Uma revisão do trajeto aguarda sua decisão.</p>}
    {open && <><ErrorAlert error={error ?? revision.error ?? routeRead.error} />{notice && <p role="status">{notice}</p>}
      {!online && <p role="status">Sem conexão. As alterações do trecho serão conferidas ao reconectar.</p>}
      {online && !state && revision.loading && <p role="status">Consultando alterações…</p>}
      {online && revision.error && <button type="button" className={button} disabled={busy || revision.loading} onClick={revision.reload}>
        Atualizar alterações
      </button>}
      {state?.changes.map(change => <article key={change.id} className="space-y-2 rounded-lg border p-3">
        <h4 className="font-semibold">Revisão de {dateTime(change.created_at)} · {statuses[change.status]}</h4>
        <p>Embarque previsto para {dateTime(change.pickup_at)} (São Paulo).</p>
        {change.is_current && <p>Esta é a versão em uso no trecho.</p>}
        {change.previous_destination && <p>Destino anterior · {change.previous_destination}</p>}
        {change.destination && <p>Destino proposto · {change.destination}</p>}
        {!!change.stops?.length && <p>Ordem das paradas · {change.stops.join(' → ')}</p>}
        {change.remaining_minutes != null && <p>Percurso proposto de {change.remaining_minutes} min.</p>}
        {change.fare_cents != null && change.old_cents != null && <p>Preço anterior {formatCents(change.old_cents)} · Novo total e limite {formatCents(change.fare_cents)}</p>}
        {change.consumed_variable_cents != null && change.consumed_variable_cents > 0 && <p>O total inclui {formatCents(change.consumed_variable_cents)} de distância e tempo já registrados a bordo.</p>}
        {change.driver_cents != null && <p>Repasse proposto de {formatCents(change.driver_cents)}</p>}
        {change.status === 'pending' && <p>Válida até {dateTime(change.expires_at)}. A corrida vigente segue conforme a última autorização.</p>}
        {change.may_decide && change.status === 'pending' && <div className="flex flex-wrap gap-2">
          {!change.accepted_by_me && <button className={button} disabled={actionsDisabled} onClick={() => void action(async () => {
            const result=await decideAmendment(change.id,true);
            setNotice(result.status === 'applied' ? 'Revisão aplicada à mesma corrida.' : 'Aceite registrado. Aguardando os demais participantes.');
          })}>Aceitar nova rota e condições</button>}
          <button className={button} disabled={actionsDisabled} onClick={() => void action(async () => {
            await decideAmendment(change.id,false); setNotice('Revisão recusada. A última rota aceita continua vigente.');
          })}>{change.accepted_by_me ? 'Retirar aceite da revisão' : 'Recusar revisão'}</button>
        </div>}
      </article>)}
      {state?.can_propose && !state.anchor && <p>Não há ponto confirmado para calcular a alteração. Consulte o plantão antes de mudar o percurso.</p>}
      {state?.can_propose && state.anchor && <form onSubmit={submit} className="space-y-3 rounded-lg border p-3">
        <h4 className="font-semibold">Propor destino, paradas ou horário</h4>
        <p>Cálculo a partir de {state.anchor.label}. {state.status === 'boarded' && 'O total inclui o deslocamento já registrado a bordo.'}</p>
        {(routes.length > 0 || routeId) && <label className="block">Medição do novo percurso
          <select className="block border p-2" value={routeId} onChange={e => setRouteId(e.target.value)}><option value="">Calcular novo percurso</option>
            {routeId && !routes.some(c => c.id === routeId) && <option value={routeId} disabled>Medição indisponível</option>}
            {routes.map(c => <option value={c.id} key={c.id}>{c.origin?.label} → {c.destination?.label} · {c.id.slice(-6)}</option>)}
          </select></label>}
        {!routeId && <Suspense fallback={<p role="status">Carregando os pontos do percurso…</p>}>
          {areaSelect('Área do ponto de partida',from,setFrom)}
          {areaSelect('Área de destino',to,setTo)}
          {stops.map((stop,i) => <fieldset key={stop.id} className="space-y-2">
            <RidePointInput
              name={`Parada ${i + 1}`}
              value={stop.point}
              set={value => setStops(current => current.map(item => item.id === stop.id ? { ...item, point: value } : item))}
            />
            <div className="flex gap-2">{i>0 && <button type="button" className={button} onClick={() => setStops(list => {
              const reordered=[...list]; [reordered[i-1],reordered[i]]=[reordered[i],reordered[i-1]];return reordered;
            })}>Mover parada {i+1} para cima</button>}
            <button type="button" className={button} onClick={() => setStops(list => list.filter(item => item.id !== stop.id))}>Remover parada {i+1}</button></div>
          </fieldset>)}
          {stops.length<5 && <button type="button" className={button} onClick={() => {
            const stop = { id: crypto.randomUUID(), point: blank() };
            setStops(list => [...list, stop]);
          }}>Adicionar parada</button>}
          <RidePointInput name="Novo destino" value={dest} set={setDest} area={to || undefined} />
          <label className="block">Instrução para este percurso<input className="block w-full border p-2" maxLength={180} value={instruction} onChange={e=>setInstruction(e.target.value)} /></label>
        </Suspense>}
        {state.can_reschedule && <label className="block">Novo horário de embarque (São Paulo), se mudar
          <input className="block border p-2" type="datetime-local" value={time} onChange={e=>setTime(e.target.value)} /></label>}
        <p>A espera nas paradas mantém os adicionais já autorizados. Um acréscimo exige nova proposta. O horário do serviço segue a reserva original.</p>
        <button className={button} disabled={actionsDisabled || (routeId !== '' && routeRead.loading)}>Cotar revisão do trecho</button>
      </form>}
      {state && !state.can_propose && !state.changes.length && <p>Sem alteração proposta para este trecho.</p>}
    </>}
  </section>;
}
