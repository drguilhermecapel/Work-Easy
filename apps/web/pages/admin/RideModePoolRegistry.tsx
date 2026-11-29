import { useId, useState, type FormEvent } from 'react';
import ErrorAlert from '../../components/ErrorAlert';
import { secondaryButton } from '../../components/admin/styles';
import { isFuture, toInstant, useModeAction, whenSP } from '../../components/mobility/modes/modeState';
import { formatCents } from '../../lib/money';
import { useAsync } from '../../lib/useAsync';
import { rideSharedAdmin, type AdminPoolCorridor, type PoolPolicy, type PoolStop } from '../../services/rideShared';
import { Enabled, FormButtons, Money, Num, Pick, Problem, Text, Until } from './rideRegistryUi';
import { centsToInput, LIVE_RULE, localTime, parseReaisToCents, untilDay, untilText, validityForSave } from './rideRegistryFormat';
import { LocalTime, Percent, RegistryList } from './rideModeRegistryUi';

function PolicyForm({ policy, areas, reload, close }: { policy?: PoolPolicy; areas: string[]; reload: () => void; close: () => void }) {
  const id = useId(), action = useModeAction(reload);
  const [destination, setDestination] = useState(policy?.destination_area ?? '');
  const [seats, setSeats] = useState(String(policy?.seats_total ?? 3));
  const [share, setShare] = useState(centsToInput(policy?.share_bps ?? 7000));
  const [extra, setExtra] = useState(centsToInput(policy?.extra_seat_bps ?? 3000));
  const [window, setWindow] = useState(String(policy?.window_minutes ?? 15));
  const [evidence, setEvidence] = useState(policy?.evidence_ref ?? '');
  const [until, setUntil] = useState(untilDay(policy?.valid_until ?? null));
  const [enabled, setEnabled] = useState(policy?.enabled ?? false);
  const [problem, setProblem] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const shareBps = parseReaisToCents(share), extraBps = parseReaisToCents(extra), validUntil = validityForSave(until, policy?.valid_until);
    if (!destination || !validUntil || shareBps == null || shareBps < 1000 || shareBps > 10000 || extraBps == null || extraBps < 0 || extraBps > 10000)
      return setProblem('Informe destino e validade; a parcela principal vai de 10% a 100%, e a adicional de 0% a 100%.');
    const input = { destination_area: destination, seats_total: Number(seats), share_bps: shareBps, extra_seat_bps: extraBps,
      window_minutes: Number(window), evidence_ref: evidence.trim(), valid_until: validUntil, enabled };
    setProblem('');
    void action.run('pool-policy:' + JSON.stringify(input), async () => { await rideSharedAdmin.savePolicy(input); return 'Política de compartilhamento salva.'; });
  }
  return <form aria-label="Política de viagem compartilhada" className="space-y-3" onSubmit={submit}>
    <fieldset disabled={action.busy} className="grid gap-3 sm:grid-cols-2">
      <Pick id={id + '-dest'} label="Destino compartilhado" value={destination} onChange={setDestination} options={areas} disabled={!!policy} />
      <Num id={id + '-seats'} label="Lugares por viagem" value={seats} onChange={setSeats} min={2} max={6} />
      <Percent label="Parcela da corrida individual (%)" value={share} onChange={setShare} />
      <Percent label="Parcela por lugar adicional (%)" value={extra} onChange={setExtra} />
      <Num id={id + '-window'} label="Janela de agrupamento (minutos)" value={window} onChange={setWindow} min={5} max={60} />
      <Text id={id + '-ref'} label="Referência da evidência conferida" value={evidence} onChange={setEvidence} />
      <Until id={id + '-until'} value={until} onChange={setUntil} />
      <Enabled id={id + '-enabled'} label="Política habilitada no catálogo" value={enabled} onChange={setEnabled} />
    </fieldset>
    <Problem text={problem} /><FormButtons busy={action.busy} save="Salvar política compartilhada" cancel={close} />{action.message}
  </form>;
}

function CorridorForm({ corridor, areas, reload, close }: { corridor?: AdminPoolCorridor; areas: string[]; reload: () => void; close: () => void }) {
  const id = useId(), action = useModeAction(reload);
  const [savedId, setSavedId] = useState(corridor?.id);
  const [label, setLabel] = useState(corridor?.label ?? '');
  const [destination, setDestination] = useState(corridor?.destination_area ?? '');
  const [price, setPrice] = useState(centsToInput(corridor?.seat_cents ?? 0));
  const [seats, setSeats] = useState(String(corridor?.seats_total ?? 10));
  const [minutes, setMinutes] = useState(String(corridor?.minutes ?? 40));
  const [window, setWindow] = useState(String(corridor?.window_minutes ?? 30));
  const [stops, setStops] = useState<PoolStop[]>(corridor?.stops ?? [{ area: '', label: '', walk_minutes: 0, offset_minutes: 0 }]);
  const [evidence, setEvidence] = useState(corridor?.evidence_ref ?? '');
  const [until, setUntil] = useState(untilDay(corridor?.valid_until ?? null));
  const [enabled, setEnabled] = useState(corridor?.enabled ?? false);
  const [problem, setProblem] = useState('');
  const stop = (index: number, patch: Partial<PoolStop>) => setStops(stops.map((s, i) => i === index ? { ...s, ...patch } : s));
  function submit(event: FormEvent) {
    event.preventDefault();
    const cents = parseReaisToCents(price), validUntil = validityForSave(until, corridor?.valid_until);
    if (!validUntil || cents == null || cents <= 0 || !destination || stops.some((s, i) => !s.area || !s.label.trim() || s.area === destination ||
      s.offset_minutes >= Number(minutes) || (i === 0 ? s.offset_minutes !== 0 : s.offset_minutes <= stops[i - 1].offset_minutes)) ||
      new Set(stops.map((s) => s.area)).size !== stops.length)
      return setProblem('Confira o preço, a validade e os pontos: áreas distintas do destino, primeiro ponto no minuto zero e os seguintes em ordem crescente antes do fim.');
    const input = { label: label.trim(), destination_area: destination, seat_cents: cents, seats_total: Number(seats), minutes: Number(minutes),
      window_minutes: Number(window), stops: stops.map((s) => ({ ...s, label: s.label.trim() })), evidence_ref: evidence.trim(), valid_until: validUntil, enabled };
    setProblem('');
    void action.run('pool-corridor:' + JSON.stringify(input), async (key) => { const recordId = savedId ?? key; await rideSharedAdmin.saveCorridor({ id: recordId, ...input }); setSavedId(recordId); return 'Corredor compartilhado salvo.'; });
  }
  return <form aria-label="Cadastro de corredor compartilhado" className="space-y-3" onSubmit={submit}>
    <p className="text-sm">Depois do primeiro pedido, destino, pontos e duração ficam fixos. A grade diária é mantida no painel de horários.</p>
    <fieldset disabled={action.busy} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Text id={id + '-label'} label="Nome do corredor" value={label} onChange={setLabel} max={80} />
        <Pick id={id + '-dest'} label="Destino do corredor" value={destination} onChange={setDestination} options={areas} />
        <Money id={id + '-price'} label="Preço por assento (R$)" value={price} onChange={setPrice} />
        <Num id={id + '-seats'} label="Assentos do corredor" value={seats} onChange={setSeats} min={1} max={20} />
        <Num id={id + '-minutes'} label="Duração do corredor (minutos)" value={minutes} onChange={setMinutes} min={1} max={240} />
        <Num id={id + '-window'} label="Janela para pedir (minutos)" value={window} onChange={setWindow} min={5} max={90} />
        <Text id={id + '-ref'} label="Referência da evidência conferida" value={evidence} onChange={setEvidence} />
        <Until id={id + '-until'} value={until} onChange={setUntil} />
      </div>
      <fieldset className="space-y-3"><legend className="font-medium">Pontos de embarque, na ordem da viagem</legend>
        {stops.map((s, i) => <div key={i} className="grid gap-3 rounded border p-3 sm:grid-cols-2">
          <Pick id={`${id}-area-${i}`} label={`Área do ponto ${i + 1}`} value={s.area} onChange={(area) => stop(i, { area })} options={areas.filter((a) => a !== destination)} />
          <Text id={`${id}-label-${i}`} label={`Nome do ponto ${i + 1}`} value={s.label} onChange={(label) => stop(i, { label })} max={80} />
          <Num id={`${id}-walk-${i}`} label={`Caminhada até o ponto ${i + 1} (minutos)`} value={String(s.walk_minutes)} onChange={(v) => stop(i, { walk_minutes: Number(v) })} min={0} max={30} />
          <Num id={`${id}-offset-${i}`} label={`Passagem no ponto ${i + 1} (minutos após a saída)`} value={String(s.offset_minutes)} onChange={(v) => stop(i, { offset_minutes: Number(v) })} min={0} max={239} />
          <button type="button" disabled={stops.length <= 1} className={secondaryButton} onClick={() => setStops(stops.filter((_, n) => n !== i).map((s, n) => n === 0 ? { ...s, offset_minutes: 0 } : s))}>Remover ponto {i + 1}</button>
        </div>)}
        <button type="button" disabled={stops.length >= 8} className={secondaryButton} onClick={() => setStops([...stops, { area: '', label: '', walk_minutes: 0, offset_minutes: stops.at(-1)!.offset_minutes + 1 }])}>Adicionar ponto de embarque</button>
      </fieldset>
      <Enabled id={id + '-enabled'} label="Corredor habilitado no catálogo" value={enabled} onChange={setEnabled} />
    </fieldset>
    <Problem text={problem} /><FormButtons busy={action.busy} save="Salvar corredor compartilhado" cancel={close} />{action.message}
  </form>;
}

function Departures({ corridor, reload }: { corridor: AdminPoolCorridor; reload: () => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [at, setAt] = useState('');
  const [problem, setProblem] = useState('');
  const action = useModeAction(reload);
  function submit(event: FormEvent) {
    event.preventDefault();
    const instant = toInstant(at);
    if (!instant || !isFuture(instant)) return setProblem('Escolha uma partida futura, no horário de São Paulo.');
    setProblem('');
    void action.run(`pool-departure:${corridor.id}:${editing}:${instant}`, async (key) => {
      const recordId = editing === 'new' ? key : editing!;
      await rideSharedAdmin.saveDeparture(recordId, corridor.id, instant); setEditing(recordId); return 'Partida pontual salva.';
    });
  }
  return <details className="space-y-3"><summary className="cursor-pointer text-sm underline">Partidas pontuais de {corridor.label}</summary>
    <p className="text-sm">Uma partida com assento ocupado não pode mudar de horário. As partidas da grade diária continuam no painel de horários.</p>
    <ul className="space-y-2">{corridor.departures.map((d) => <li key={d.id} className="text-sm">
      {whenSP(d.departs_at)} · {d.seats_taken}/{d.seats_total} assentos ocupados
      {d.state === 'forming' && d.seats_taken === 0 && <button type="button" className={secondaryButton} onClick={() => { setEditing(d.id); setAt(localTime(d.departs_at)); }}>Alterar partida de {whenSP(d.departs_at)}</button>}
    </li>)}</ul>
    <button type="button" className={secondaryButton} onClick={() => { setEditing('new'); setAt(''); }}>Adicionar partida pontual</button>
    {editing && <form aria-label={`Partida pontual de ${corridor.label}`} className="space-y-3" onSubmit={submit}>
      <LocalTime label="Partida pontual (São Paulo)" value={at} onChange={setAt} />
      <Problem text={problem} /><FormButtons busy={action.busy} save="Salvar partida pontual" cancel={() => setEditing(null)} />{action.message}
    </form>}
  </details>;
}

export default function RideModePoolRegistry() {
  const { data, loading, error, reload } = useAsync(rideSharedAdmin.registry, 'registry-pool');
  return <section className="space-y-5" aria-label="Cadastros de viagens compartilhadas">
    <p className="text-sm">Políticas de agrupamento e corredores com pontos fixos. {LIVE_RULE}</p>
    {data?.simulation && <p className="text-sm text-amber-900">Ensaio com dados fictícios, sem cobrança.</p>}
    {loading && <p role="status">Consultando cadastros…</p>}<ErrorAlert error={error} />
    {data && <>
      <RegistryList title="Políticas de viagem compartilhada" add="Cadastrar política compartilhada" items={data.policies ?? []} identify={(p) => p.destination_area} label={(p) => `política de ${p.destination_area}`}
        summary={(p) => <p className="text-sm">{p.enabled ? 'Habilitada' : 'Desabilitada'} · {p.seats_total} lugares · {(p.share_bps / 100).toLocaleString('pt-BR')}% da corrida individual · evidência {p.evidence_ref} · {untilText(p.valid_until)}</p>}
        form={(policy, close) => <PolicyForm policy={policy} areas={data.areas} reload={reload} close={close} />} />
      <RegistryList title="Corredores compartilhados" add="Cadastrar corredor compartilhado" items={data.corridors} identify={(c) => c.id} label={(c) => c.label}
        summary={(c) => <><p className="text-sm">{c.enabled ? 'Habilitado' : 'Desabilitado'} · destino {c.destination_area} · {formatCents(c.seat_cents)}/assento · {c.minutes} min · evidência {c.evidence_ref} · {untilText(c.valid_until)}</p><Departures corridor={c} reload={reload} /></>}
        form={(corridor, close) => <CorridorForm corridor={corridor} areas={data.areas} reload={reload} close={close} />} />
    </>}
  </section>;
}
