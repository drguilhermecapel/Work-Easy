import { useId, useState, type FormEvent } from 'react';
import { secondaryButton } from '../../components/admin/styles';
import { useModeAction } from '../../components/mobility/modes/modeState';
import { rideTransit, type TransitLineInput, type TransitLineKind, type TransitRegistry } from '../../services/rideTransit';
import { Enabled, FormButtons, Pick, Problem, Text, Until } from './rideRegistryUi';
import { untilDay, validityForSave } from './rideRegistryFormat';
import { Choice, Note } from './rideModeRegistryUi';
import { LINE_KINDS, TRANSIT_KINDS } from './rideTransitRegistryFormat';

type Operator = TransitRegistry['operators'][number];
type Line = TransitRegistry['lines'][number];
type Props<T> = { item?: T; data: TransitRegistry; reload: () => void; close: () => void };

export function OperatorForm({ item, reload, close }: Props<Operator>) {
  const id = useId(), action = useModeAction(reload);
  const [savedId, setSavedId] = useState(item?.id);
  const [name, setName] = useState(item?.name ?? '');
  const [reference, setReference] = useState(item?.contract_ref ?? '');
  const [kinds, setKinds] = useState(item?.kinds ?? []);
  const [until, setUntil] = useState(untilDay(item?.valid_until ?? null));
  const [enabled, setEnabled] = useState(item?.enabled ?? false);
  const [problem, setProblem] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    const validUntil = validityForSave(until, item?.valid_until);
    if (!kinds.length || !validUntil) return setProblem('Marque ao menos uma atividade e informe a validade do contrato.');
    setProblem('');
    void action.run('transit-operator:' + JSON.stringify([item?.id, name, reference, kinds, validUntil, enabled]), async (key) => {
      const recordId = savedId ?? key;
      await rideTransit.saveOperator(recordId, name.trim(), reference.trim(), kinds, validUntil, enabled);
      setSavedId(recordId);
      return 'Operador de transporte salvo.';
    });
  }
  return <form aria-label="Cadastro de operador de transporte" className="space-y-3" onSubmit={submit}>
    <fieldset disabled={action.busy} className="space-y-3">
      <Text id={id + '-name'} label="Nome do operador" value={name} onChange={setName} max={80} />
      <Text id={id + '-ref'} label="Referência do contrato do operador" value={reference} onChange={setReference} />
      <fieldset className="space-y-2"><legend className="font-medium">Atividades do operador</legend>{Object.entries(TRANSIT_KINDS).map(([kind, label]) =>
        <Enabled key={kind} id={id + '-' + kind} label={label} value={kinds.includes(kind)} onChange={(checked) => setKinds(checked ? [...kinds, kind] : kinds.filter((k) => k !== kind))} />
      )}</fieldset>
      <Until id={id + '-until'} value={until} onChange={setUntil} />
      <Enabled id={id + '-enabled'} label="Operador habilitado no catálogo" value={enabled} onChange={setEnabled} />
    </fieldset>
    <Problem text={problem} /><FormButtons busy={action.busy} save="Salvar operador" cancel={close} />{action.message}
  </form>;
}

export function LineForm({ item, data, reload, close }: Props<Line>) {
  const id = useId(), action = useModeAction(reload);
  const [savedId, setSavedId] = useState(item?.id);
  const [operator, setOperator] = useState(item?.operator_id ?? '');
  const [code, setCode] = useState(item?.code ?? '');
  const [name, setName] = useState(item?.name ?? '');
  const [kind, setKind] = useState<TransitLineKind>(item?.kind ?? 'bus');
  const [reference, setReference] = useState(item?.licence_ref ?? '');
  const [until, setUntil] = useState(untilDay(item?.licence_until ?? null));
  const [enabled, setEnabled] = useState(item?.enabled ?? false);
  const [stops, setStops] = useState<TransitLineInput['stops']>(item?.stops.map(({ area, name, accessible, access_note }) => ({ area, name, accessible, access_note })) ??
    [{ area: '', name: '', accessible: false, access_note: '' }, { area: '', name: '', accessible: false, access_note: '' }]);
  const [problem, setProblem] = useState('');
  const stop = (index: number, patch: Partial<TransitLineInput['stops'][number]>) => setStops(stops.map((s, i) => i === index ? { ...s, ...patch } : s));
  function submit(event: FormEvent) {
    event.preventDefault();
    const validUntil = validityForSave(until, item?.licence_until);
    if (!operator || !validUntil || stops.length < 2 || stops.some((s) => !s.area || !s.name.trim()))
      return setProblem('Escolha o operador, a validade e ao menos duas paradas com área e nome.');
    const input = { operator, code: code.trim(), name: name.trim(), kind, licence_ref: reference.trim(), licence_until: validUntil, enabled,
      stops: stops.map((s) => ({ ...s, name: s.name.trim(), access_note: s.access_note?.trim() || null })) };
    setProblem('');
    void action.run('transit-line:' + JSON.stringify(input), async (key) => {
      const recordId = savedId ?? key;
      await rideTransit.saveLine({ id: recordId, ...input }); setSavedId(recordId); return 'Linha e paradas salvas.';
    });
  }
  function move(index: number, by: number) {
    const next = [...stops];
    [next[index], next[index + by]] = [next[index + by], next[index]];
    setStops(next);
  }
  return <form aria-label="Cadastro de linha e paradas" className="space-y-3" onSubmit={submit}>
    <p className="text-sm">A ordem das paradas define o trajeto. Para mudar área, nome ou ordem de uma parada conectada a outra linha, remova primeiro a conexão. Depois confira e cadastre a conexão novamente. Acessibilidade e notas podem ser atualizadas sem remover a ligação.</p>
    <fieldset disabled={action.busy} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Choice label="Operador da linha" value={operator} onChange={setOperator} disabled={!!savedId}
          options={data.operators.filter((o) => o.kinds.includes('transit_info') || o.id === operator).map((o) => ({ value: o.id, label: o.name }))} />
        <Text id={id + '-code'} label="Código público da linha" value={code} onChange={setCode} max={20} />
        <Text id={id + '-name'} label="Nome da linha" value={name} onChange={setName} max={80} />
        <Choice label="Tipo da linha" value={kind} onChange={(k) => setKind(k as TransitLineKind)} options={Object.entries(LINE_KINDS).map(([value, label]) => ({ value, label }))} />
        <Text id={id + '-ref'} label="Referência da licença dos dados" value={reference} onChange={setReference} />
        <Until id={id + '-until'} value={until} onChange={setUntil} />
      </div>
      <fieldset className="space-y-3"><legend className="font-medium">Paradas na ordem da linha</legend>
        {stops.map((s, i) => <div key={i} className="space-y-3 rounded border p-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <Pick id={`${id}-area-${i}`} label={`Área da parada ${i + 1}`} value={s.area} onChange={(area) => stop(i, { area })} options={data.areas} />
            <Text id={`${id}-name-${i}`} label={`Nome da parada ${i + 1}`} value={s.name} onChange={(name) => stop(i, { name })} max={80} />
            <Note label={`Informação de acesso da parada ${i + 1} (opcional)`} value={s.access_note ?? ''} onChange={(access_note) => stop(i, { access_note })} />
            <Enabled id={`${id}-access-${i}`} label={`Parada ${i + 1} acessível sem degraus`} value={s.accessible} onChange={(accessible) => stop(i, { accessible })} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={i === 0} className={secondaryButton} onClick={() => move(i, -1)}>Antecipar parada {i + 1}</button>
            <button type="button" disabled={i === stops.length - 1} className={secondaryButton} onClick={() => move(i, 1)}>Adiar parada {i + 1}</button>
            <button type="button" disabled={stops.length <= 2} className={secondaryButton} onClick={() => setStops(stops.filter((_, n) => n !== i))}>Remover parada {i + 1}</button>
          </div>
        </div>)}
        <button type="button" disabled={stops.length >= 40} className={secondaryButton} onClick={() => setStops([...stops, { area: '', name: '', accessible: false, access_note: '' }])}>Adicionar parada</button>
      </fieldset>
      <Enabled id={id + '-enabled'} label="Linha habilitada na consulta" value={enabled} onChange={setEnabled} />
    </fieldset>
    <Problem text={problem} /><FormButtons busy={action.busy} save="Salvar linha e paradas" cancel={close} />{action.message}
  </form>;
}
