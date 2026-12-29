import { useEffect, useRef, useState } from 'react';
import type { RideAddressFlags } from '../../../config/features';
import { mudar as t } from '../../../copy/corrida/mudar';
import { formatCents } from '../../../lib/money';
import { useAsync } from '../../../lib/useAsync';
import { usePolling } from '../../../lib/usePolling';
import type { AddressPoint } from '../../../services/addressSearch';
import { amendmentState, decideAmendment, priceTripChange, type RideAmendment } from '../../../services/rideAmendments';
import { forDriver, type RideRequestPoint } from '../../../services/rideRequest';
import AddressSearch from '../../address/AddressSearch';
import Button from '../../ui/Button';
import { SearchCredit } from './RidePrivacyNote';

interface Props {
  leg: string;
  trip: { origin: RideRequestPoint; destination: RideRequestPoint };
  /** The stops still ahead; a change keeps them. */
  stops: RideRequestPoint[];
  flags: RideAddressFlags;
  /** The person is in the car: the price counts what was travelled. */
  riding?: boolean;
  onApplied: () => void;
}

const MAX_STOPS = 5;
const WAIT_MS = 5000;
const place = ({ label, lat, lng }: AddressPoint | RideRequestPoint) => ({ label: forDriver(label), lat, lng });
const difference = (now: number, before: number) => now === before ? t.igual
  : now > before ? t.aMais(formatCents(now - before)) : t.aMenos(formatCents(before - now));

/**
 * Another destination or one more stop (plan CP-12), over the chain that already exists. The new price always shows
 * before the tap that accepts it, and the ride stays as it was until the driver agrees too.
 */
export default function RideChangeTrip({ leg, trip, stops, flags, riding = false, onApplied }: Props) {
  const state = useAsync(() => amendmentState(leg), leg);
  const [editing, setEditing] = useState<'destination' | 'stop' | null>(null);
  const [busy, setBusy] = useState<'price' | 'decide' | null>(null);
  const [said, setSaid] = useState('');
  const [problem, setProblem] = useState('');
  /** The one on the screen: the last read of it may be older than the last tap. */
  const [followed, setFollowed] = useState<RideAmendment | null>(null);
  const [agreed, setAgreed] = useState('');
  // Already answered: an older read may still say that it waits
  const [closed, setClosed] = useState('');
  const running = useRef(false);
  const box = useRef<HTMLDivElement>(null);

  const listed = state.data?.changes ?? [];
  const read = listed.find(change => change.id === followed?.id);
  // Also the one left open before the page was read again
  const waiting = followed ?? listed.find(change => change.status === 'pending' && change.may_decide && change.id !== closed) ?? null;
  if (waiting && !followed) setFollowed(waiting);
  const mine = !!waiting && (agreed === waiting.id || waiting.accepted_by_me);
  usePolling(() => { if (!state.loading) state.reload(); }, { enabled: !!followed, intervalMs: WAIT_MS });

  const applied = useRef(onApplied);
  useEffect(() => { applied.current = onApplied; });
  const close = (text: string) => { setClosed(followed?.id ?? ''); setFollowed(null); setAgreed(''); setSaid(text); };
  const outcome = read && read.status !== 'pending' ? read.status : null;
  if (followed && outcome) close(outcome === 'applied' ? t.mudou : outcome === 'declined' ? t.recusada : t.venceu);
  const done = said === t.mudou;
  useEffect(() => { if (done) applied.current(); }, [done]);
  const step = editing ?? followed?.id;
  useEffect(() => { if (step) box.current?.scrollIntoView?.({ block: 'center' }); }, [step]);

  const run = async (kind: 'price' | 'decide', work: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(kind);
    setSaid('');
    setProblem('');
    try { await work(); } catch { setProblem(t.naoDeu); state.reload(); } finally { running.current = false; setBusy(null); }
  };
  const price = (point: AddressPoint) => run('price', async () => {
    const answer = await priceTripChange(leg, (editing === 'stop' ? [...stops, point] : stops).map(place), place(editing === 'stop' ? trip.destination : point));
    if (typeof answer === 'string') return setProblem(answer === 'outside' ? t.fora : t.semPosicao);
    setEditing(null);
    setFollowed(answer);
  });
  const decide = (change: RideAmendment, accept: boolean) => run('decide', async () => {
    const { status } = await decideAmendment(change.id, accept);
    if (!accept) close(t.mantida);
    else if (status === 'applied') close(t.mudou);
    else { setAgreed(change.id); state.reload(); }
  });

  const open = (kind: 'destination' | 'stop') => { setSaid(''); setProblem(''); setEditing(kind); };
  if (!state.data?.can_propose) return null;
  return <div ref={box} className="space-y-3">
    <p role="status">{said}</p>
    {problem && <p role="alert">{problem}</p>}
    {followed ? <div role="group" aria-label={t.confira} className="space-y-3 rounded-xl border border-gray-200 bg-gray-50 p-3">
      <p className="font-semibold">{t.confira}</p>
      {!!followed.stops?.length && <p>{t.paradas} <strong>{followed.stops.join(', ')}</strong></p>}
      {followed.destination && <p>{t.destino} <strong>{followed.destination}</strong></p>}
      {followed.fare_cents != null && followed.old_cents != null && <p>{t.novoPreco} <strong>{formatCents(followed.fare_cents)}</strong> {difference(followed.fare_cents, followed.old_cents)}</p>}
      {riding && <p>{t.jaConta}</p>}
      {mine ? <>
        <p role="status">{t.esperando}</p>
        <Button type="button" variant="simpleSecondary" disabled={!!busy} onClick={() => void decide(followed, false)}>{t.desistir}</Button>
      </> : <>
        <p>{t.motoristaConfirma}</p>
        <Button type="button" variant="simple" disabled={!!busy} onClick={() => void decide(followed, true)}>{busy ? t.confirmando : t.confirmar}</Button>
        <Button type="button" variant="simpleSecondary" disabled={!!busy} onClick={() => void decide(followed, false)}>{t.manter}</Button>
      </>}
    </div> : busy === 'price' ? <p role="status">{t.calculando}</p>
      : editing ? <>
        <AddressSearch key={editing} autoFocus signedIn label={editing === 'stop' ? t.ondeParar : t.novoDestino} value={null} near={trip.destination} flags={flags}
          onChange={point => { if (point) void price(point); }} />
        <Button type="button" variant="simpleSecondary" onClick={() => setEditing(null)}>{t.voltar}</Button>
        <SearchCredit />
      </> : <div className="grid gap-2 sm:grid-cols-2">
        <Button type="button" variant="simpleSecondary" onClick={() => open('destination')}>{t.mudarDestino}</Button>
        {stops.length < MAX_STOPS && <Button type="button" variant="simpleSecondary" onClick={() => open('stop')}>{t.adicionarParada}</Button>}
      </div>}
  </div>;
}
