import { useId, useState, type FormEvent } from 'react';
import ErrorAlert from '../../components/ErrorAlert';
import { ActionButton } from '../../components/admin/ConfirmAction';
import { useModeAction, whenSP } from '../../components/mobility/modes/modeState';
import { useAsync } from '../../lib/useAsync';
import { rideTransit, type TransitInterruptionReason, type TransitRegistry, type TransitRequestKind } from '../../services/rideTransit';
import { Enabled, FormButtons, Num, Pick, Problem, Text, Until } from './rideRegistryUi';
import { LIVE_RULE, localTime, untilDay, untilText, validPeriod, validityForSave } from './rideRegistryFormat';
import { Choice, LocalTime, Note, RegistryList } from './rideModeRegistryUi';
import { LineForm, OperatorForm } from './rideTransitRegistryForms';
import { LINE_KINDS, lineChoices, lineName, TRANSIT_KINDS } from './rideTransitRegistryFormat';

type Connection = TransitRegistry['connections'][number];
type Interruption = TransitRegistry['interruptions'][number];
type Inventory = TransitRegistry['inventory'][number];
type Props<T> = { item?: T; data: TransitRegistry; reload: () => void; close: () => void };
const REASONS: Record<TransitInterruptionReason, string> = { works: 'Obras', incident: 'Incidente', strike: 'Greve', weather: 'Condições do tempo', other: 'Outro motivo' };
const connectionKey = (c: Connection) => `${c.from_line}:${c.from_seq}:${c.to_line}:${c.to_seq}`;

function ConnectionSummary({ item, data, reload }: { item: Connection; data: TransitRegistry; reload: () => void }) {
  const [message, setMessage] = useState('');
  const stopName = (line: string, seq: number) => data.lines.find((l) => l.id === line)?.stops.find((s) => s.seq === seq)?.name ?? `Parada ${seq}`;
  const from = `${stopName(item.from_line, item.from_seq)} (${lineName(data, item.from_line)})`;
  const to = `${stopName(item.to_line, item.to_seq)} (${lineName(data, item.to_line)})`;
  return <div className="space-y-2">
    <p className="text-sm">{from} ↔ {to} · caminhada de {item.walk_minutes} min · {item.step_free ? 'sem degraus' : 'com barreiras ou acesso não confirmado'}{item.note ? ` · ${item.note}` : ''}</p>
    <ActionButton label="Remover conexão" title="Remover conexão entre linhas" reason="none" tone="danger" confirmLabel="Confirmar remoção da conexão"
      description={<p>A caminhada entre {from} e {to} deixará de ser sugerida nos dois sentidos. A remoção fica na auditoria. Confira as paradas antes de cadastrar novamente a ligação.</p>}
      onConfirm={async () => {
        const removed = await rideTransit.removeConnection(item.from_line, item.from_seq, item.to_line, item.to_seq);
        setMessage(removed ? 'Conexão removida.' : 'Esta conexão já estava removida.');
      }} onDone={reload} />
    {message && <p role="status">{message}</p>}
  </div>;
}

function ConnectionForm({ item, data, reload, close }: Props<Connection>) {
  const id = useId(), action = useModeAction(reload);
  const [from, setFrom] = useState(item?.from_line ?? ''), [to, setTo] = useState(item?.to_line ?? '');
  const [fromSeq, setFromSeq] = useState(String(item?.from_seq ?? '')), [toSeq, setToSeq] = useState(String(item?.to_seq ?? ''));
  const [minutes, setMinutes] = useState(String(item?.walk_minutes ?? 5));
  const [stepFree, setStepFree] = useState(item?.step_free ?? false), [note, setNote] = useState(item?.note ?? '');
  const [problem, setProblem] = useState('');
  const stops = (line: string) => (data.lines.find((l) => l.id === line)?.stops ?? []).map((s) => ({ value: String(s.seq), label: `${s.seq}. ${s.name} · ${s.area}` }));
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!from || !to || from === to || !fromSeq || !toSeq) return setProblem('Escolha duas linhas diferentes e uma parada de cada linha.');
    setProblem('');
    void action.run('transit-connection:' + JSON.stringify([from, fromSeq, to, toSeq, minutes, stepFree, note]), async () => {
      await rideTransit.saveConnection(from, Number(fromSeq), to, Number(toSeq), Number(minutes), stepFree, note.trim() || null); return 'Conexão entre linhas salva.';
    });
  }
  return <form aria-label="Cadastro de conexão entre linhas" className="space-y-3" onSubmit={submit}>
    <p className="text-sm">A conexão de caminhada vale nos dois sentidos.</p>
    <fieldset disabled={action.busy} className="grid gap-3 sm:grid-cols-2">
      <Choice label="Primeira linha" value={from} disabled={!!item} onChange={(v) => { setFrom(v); setFromSeq(''); }} options={lineChoices(data)} />
      <Choice label="Parada da primeira linha" value={fromSeq} disabled={!!item} onChange={setFromSeq} options={stops(from)} />
      <Choice label="Segunda linha" value={to} disabled={!!item} onChange={(v) => { setTo(v); setToSeq(''); }} options={lineChoices(data).filter((l) => l.value !== from)} />
      <Choice label="Parada da segunda linha" value={toSeq} disabled={!!item} onChange={setToSeq} options={stops(to)} />
      <Num id={id + '-minutes'} label="Caminhada entre as linhas (minutos)" value={minutes} onChange={setMinutes} min={1} max={30} />
      <Note label="Orientação da conexão (opcional)" value={note} onChange={setNote} />
      <Enabled id={id + '-free'} label="Conexão acessível sem degraus" value={stepFree} onChange={setStepFree} />
    </fieldset>
    <Problem text={problem} /><FormButtons busy={action.busy} save="Salvar conexão" cancel={close} />{action.message}
  </form>;
}

function InterruptionForm({ item, data, reload, close }: Props<Interruption>) {
  const id = useId(), action = useModeAction(reload);
  const [savedId, setSavedId] = useState(item?.id);
  const [line, setLine] = useState(item?.line_id ?? '');
  const [from, setFrom] = useState(localTime(item?.from)), [until, setUntil] = useState(localTime(item?.until));
  const [reason, setReason] = useState<TransitInterruptionReason>(item?.reason ?? 'works');
  const [note, setNote] = useState(item?.note ?? ''), [problem, setProblem] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const period = validPeriod(from, until);
    if (!line || !period) return setProblem('Escolha a linha e um fim posterior ao início da interrupção.');
    setProblem('');
    void action.run('transit-interruption:' + JSON.stringify([item?.id, line, period, reason, note]), async (key) => {
      const recordId = savedId ?? key;
      await rideTransit.recordInterruption(recordId, line, period.from, period.until, reason, note.trim()); setSavedId(recordId); return 'Interrupção de linha salva.';
    });
  }
  return <form aria-label="Registro de interrupção de linha" className="space-y-3" onSubmit={submit}>
    <p className="text-sm">Ajuste o fim de uma interrupção existente para registrar a retomada da linha. O período máximo é de 90 dias.</p>
    <fieldset disabled={action.busy} className="grid gap-3 sm:grid-cols-2">
      <Choice label="Linha interrompida" value={line} onChange={setLine} disabled={!!savedId} options={lineChoices(data)} />
      <Choice label="Motivo da interrupção" value={reason} onChange={(v) => setReason(v as TransitInterruptionReason)} options={Object.entries(REASONS).map(([value, label]) => ({ value, label }))} />
      <LocalTime label="Início da interrupção (São Paulo)" value={from} onChange={setFrom} />
      <LocalTime label="Fim da interrupção (São Paulo)" value={until} onChange={setUntil} />
      <Text id={id + '-note'} label="Aviso da interrupção, sem dados pessoais" value={note} onChange={setNote} max={200} />
    </fieldset>
    <Problem text={problem} /><FormButtons busy={action.busy} save="Salvar interrupção" cancel={close} />{action.message}
  </form>;
}

function InventoryForm({ item, data, reload, close }: Props<Inventory>) {
  const id = useId(), action = useModeAction(reload);
  const [operator, setOperator] = useState(item?.operator_id ?? ''), [area, setArea] = useState(item?.area ?? '');
  const [kind, setKind] = useState<TransitRequestKind | ''>(item?.kind ?? '');
  const [units, setUnits] = useState(String(item?.units ?? 0)), [reference, setReference] = useState(item?.evidence_ref ?? '');
  const [until, setUntil] = useState(untilDay(item?.valid_until ?? null)), [problem, setProblem] = useState('');
  const kinds = data.operators.find((o) => o.id === operator)?.kinds.filter((k) => k !== 'transit_info') ?? [];
  function submit(event: FormEvent) {
    event.preventDefault();
    const validUntil = validityForSave(until, item?.valid_until);
    if (!operator || !area || !kind || !kinds.includes(kind) || !validUntil) return setProblem('Escolha operador, atividade, área e validade.');
    setProblem('');
    void action.run('transit-inventory:' + JSON.stringify([operator, area, kind, units, reference, validUntil]), async () => {
      await rideTransit.saveInventory(operator, area, kind, Number(units), reference.trim(), validUntil); return 'Disponibilidade do operador salva.';
    });
  }
  return <form aria-label="Disponibilidade por operador e área" className="space-y-3" onSubmit={submit}>
    <p className="text-sm">Unidades que o operador atende ao mesmo tempo. Zero suspende novas solicitações; pedidos existentes mantêm seu fluxo com o operador.</p>
    <fieldset disabled={action.busy} className="grid gap-3 sm:grid-cols-2">
      <Choice label="Operador responsável" value={operator} disabled={!!item} onChange={(v) => { setOperator(v); setKind(''); }} options={data.operators.map((o) => ({ value: o.id, label: o.name }))} />
      <Choice label="Atividade disponível" value={kind} disabled={!!item} onChange={(v) => setKind(v as TransitRequestKind)} options={kinds.map((value) => ({ value, label: TRANSIT_KINDS[value] }))} />
      <Pick id={id + '-area'} label="Área da disponibilidade" value={area} onChange={setArea} options={data.areas} disabled={!!item} />
      <Num id={id + '-units'} label="Unidades simultâneas" value={units} onChange={setUnits} min={0} max={10000} />
      <Text id={id + '-ref'} label="Referência da disponibilidade conferida" value={reference} onChange={setReference} />
      <Until id={id + '-until'} value={until} onChange={setUntil} />
    </fieldset>
    <Problem text={problem} /><FormButtons busy={action.busy} save="Salvar disponibilidade" cancel={close} />{action.message}
  </form>;
}

export default function RideModeTransit() {
  const { data, loading, error, reload } = useAsync(rideTransit.registry, 'registry-transit');
  return <section aria-label="Cadastros de transporte público e micromobilidade" className="space-y-5">
    <p className="text-sm">Mantenha os dados licenciados das linhas e a disponibilidade informada pelos operadores. {LIVE_RULE}</p>
    <p className="text-sm">Informação de linhas, pedidos ao operador e venda de bilhetes têm autorizações próprias. O cadastro não confirma pedidos nem movimenta valores.</p>
    {data?.simulation && <p className="text-sm text-amber-900">Ensaio com dados fictícios.</p>}
    {loading && <p role="status">Consultando cadastros…</p>}<ErrorAlert error={error} />
    {data && <>
      <RegistryList title="Operadores de transporte" add="Cadastrar operador" items={data.operators} identify={(o) => o.id} label={(o) => o.name}
        summary={(o) => <p className="text-sm">{o.enabled ? 'Habilitado' : 'Desabilitado'} · {o.kinds.map((k) => TRANSIT_KINDS[k]).join(', ')} · contrato {o.contract_ref} · {untilText(o.valid_until)}</p>}
        form={(item, close) => <OperatorForm item={item} data={data} reload={reload} close={close} />} />
      <RegistryList title="Linhas e paradas" add="Cadastrar linha e paradas" items={data.lines} identify={(l) => l.id} label={(l) => `${l.code} · ${l.name}`}
        summary={(l) => <><p className="text-sm">{LINE_KINDS[l.kind]} · {l.enabled ? 'Habilitada' : 'Desabilitada'} · licença {l.licence_ref} · {untilText(l.licence_until)}</p>
          <ol className="list-inside list-decimal text-sm">{l.stops.map((s) => <li key={s.seq}>{s.name} · {s.area} · {s.accessible ? 'sem degraus' : 'acessibilidade não confirmada'}{s.access_note ? ` · ${s.access_note}` : ''}</li>)}</ol></>}
        form={(item, close) => <LineForm item={item} data={data} reload={reload} close={close} />} />
      <RegistryList title="Conexões entre linhas" add="Cadastrar conexão" items={data.connections} identify={connectionKey} label={(c) => `conexão ${lineName(data, c.from_line)} / ${lineName(data, c.to_line)}`}
        summary={(item) => <ConnectionSummary item={item} data={data} reload={reload} />}
        form={(item, close) => <ConnectionForm item={item} data={data} reload={reload} close={close} />} />
      <RegistryList title="Interrupções de linhas" add="Registrar interrupção" items={data.interruptions} identify={(i) => i.id} label={(i) => `interrupção ${lineName(data, i.line_id)} · ${whenSP(i.from)}`}
        summary={(i) => <p className="text-sm">{REASONS[i.reason]} · até {whenSP(i.until)} · {i.note}</p>}
        form={(item, close) => <InterruptionForm item={item} data={data} reload={reload} close={close} />} />
      <RegistryList title="Disponibilidade dos operadores" add="Cadastrar disponibilidade" items={data.inventory} identify={(i) => `${i.operator_id}:${i.area}:${i.kind}`}
        label={(i) => `${data.operators.find((o) => o.id === i.operator_id)?.name ?? 'Operador'} · ${TRANSIT_KINDS[i.kind]} · ${i.area}`}
        summary={(i) => <p className="text-sm">{i.units} unidades · {i.taken} ocupadas · evidência {i.evidence_ref} · {untilText(i.valid_until)}</p>}
        form={(item, close) => <InventoryForm item={item} data={data} reload={reload} close={close} />} />
    </>}
  </section>;
}
