import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeftRight } from 'lucide-react';
import { formatCents } from '../../lib/money';
import type { ShiftChange, TeamShift } from '../../services/teamShifts';
import ErrorAlert from '../ErrorAlert';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Card from '../ui/Card';
import EmptyState from '../ui/EmptyState';
import Field from '../ui/Field';
import { inputClass } from '../ui/classes';
import { formatShift, isUpcoming, memberLabel, occupationLabel, type ShiftPanelProps } from './agenda';
import { useShiftAction } from './useShiftAction';

const labels = { cover: 'Substituição', pass: 'Passagem', swap: 'Troca' };
const statuses = {
  pending: 'Aguardando colega', accepted: 'Aguardando gestão', approved: 'Aprovada',
  rejected: 'Recusada', canceled: 'Cancelada',
};
const ongoing = (change: ShiftChange) => change.status === 'pending' || change.status === 'accepted';
const description = (shift: TeamShift) =>
  `${formatShift(shift)} · ${occupationLabel(shift.occupation_slug)} · ${formatCents(shift.rate_cents)}`;

interface Props extends ShiftPanelProps {
  now: number;
}

function Solicitar({ dashboard, refresh, now }: Props) {
  const [params] = useSearchParams();
  const [shiftId, setShiftId] = useState(params.get('turno') ?? '');
  const [kind, setKind] = useState<ShiftChange['kind']>('cover');
  const [target, setTarget] = useState('');
  const [other, setOther] = useState('');
  const { busy, error, run } = useShiftAction(refresh);
  const reserved = new Set(dashboard.changes.filter(ongoing).flatMap(row => [row.shift_id, row.other_shift_id]));
  const available = dashboard.shifts.filter(row => isUpcoming(row, now) && !reserved.has(row.id));
  const own = available.filter(row => row.provider_id === dashboard.user_id);
  const selected = own.find(row => row.id === shiftId);
  const team = dashboard.teams.find(row => row.id === selected?.team_id);
  const colleagues = dashboard.members.filter(member => selected && member.team_id === selected.team_id
    && member.user_id !== dashboard.user_id && member.user_id !== team?.manager_id && member.occupations.includes(selected.occupation_slug));
  const colleague = colleagues.find(member => member.user_id === target);
  const alternatives = available.filter(row => row.team_id === selected?.team_id && row.provider_id === colleague?.user_id
    && dashboard.occupations.includes(row.occupation_slug));
  const incoming = alternatives.find(row => row.id === other);
  const ready = selected && (kind === 'cover' || (colleague && (kind === 'pass' || incoming)));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready || !selected) return;
    if (await run('change', {
      kind, shift_id: selected.id,
      ...(kind !== 'cover' && { target_id: target }),
      ...(kind === 'swap' && { other_shift_id: other }),
    }, 'Solicitação enviada. Você continua responsável até a aprovação da gestão.')) {
      setShiftId('');
      setTarget('');
      setOther('');
    }
  };
  if (!own.length) return <EmptyState>Você pode pedir uma mudança em um plantão futuro que ainda não tenha solicitação em aberto.</EmptyState>;
  return (
    <Card as="section">
      <h2 className="text-lg font-bold flex items-center gap-2"><ArrowLeftRight size={18} aria-hidden="true" className="text-primary" /> Pedir mudança</h2>
      <p className="text-sm text-gray-600 mt-1">O plantão continua sob sua responsabilidade até o aceite do colega e a aprovação da gestão.</p>
      <form aria-label="Pedir mudança" onSubmit={submit} className="space-y-3 mt-4">
        <Field id="troca-origem" label="Meu plantão">
          <select className={inputClass} id="troca-origem" required value={selected?.id ?? ''}
            onChange={event => { setShiftId(event.target.value); setTarget(''); setOther(''); }}>
            <option value="">Escolha o plantão</option>
            {own.map(row => <option key={row.id} value={row.id}>
              {dashboard.teams.find(item => item.id === row.team_id)?.name} · {description(row)}
            </option>)}
          </select>
        </Field>
        <fieldset className="space-y-1 text-sm">
          <legend className="font-medium mb-1">Tipo de mudança</legend>
          {(['cover', 'pass', 'swap'] as const).map(key => <label key={key} className="flex items-center gap-2">
            <input type="radio" name="modalidade" checked={kind === key} onChange={() => setKind(key)} />
            {{ cover: 'Pedir substituição à equipe', pass: 'Passar para um colega', swap: 'Trocar por outro plantão' }[key]}
          </label>)}
        </fieldset>
        {selected && kind !== 'cover' && <Field id="troca-destino" label="Colega habilitado">
          <select id="troca-destino" className={inputClass} value={colleague?.user_id ?? ''} required
            onChange={event => { setTarget(event.target.value); setOther(''); }}>
            <option value="">{colleagues.length ? 'Escolha um colega' : 'Nenhum colega habilitado na equipe'}</option>
            {colleagues.map(row => <option key={row.user_id} value={row.user_id}>{row.name}</option>)}
          </select>
        </Field>}
        {kind === 'swap' && colleague && <Field id="troca-retorno" label="Plantão que vou assumir">
          <select id="troca-retorno" className={inputClass} value={incoming?.id ?? ''} required onChange={event => setOther(event.target.value)}>
            <option value="">{alternatives.length ? 'Escolha o plantão' : 'Não há plantão compatível'}</option>
            {alternatives.map(row => <option key={row.id} value={row.id}>{description(row)}</option>)}
          </select>
        </Field>}
        {incoming && kind === 'swap' && <p className="text-sm">
          Valor líquido previsto para o novo plantão de {formatCents(incoming.rate_cents - incoming.fee_cents)}.
        </p>}
        <ErrorAlert error={error} />
        <Button type="submit" disabled={busy || !ready}>Enviar solicitação</Button>
      </form>
    </Card>
  );
}

function Pedido({ dashboard, manager, refresh, change, now }: Props & { change: ShiftChange }) {
  const { run, busy, error } = useShiftAction(refresh);
  const shift = dashboard.shifts.find(row => row.id === change.shift_id);
  if (!shift) return null;
  const other = dashboard.shifts.find(row => row.id === change.other_shift_id);
  const own = change.requester_id === dashboard.user_id;
  const recipient = change.target_id === dashboard.user_id;
  const future = isUpcoming(shift, now) && (!other || isUpcoming(other, now));
  const canAccept = !manager && !own && (recipient || !change.target_id) && change.status === 'pending'
    && dashboard.occupations.includes(shift.occupation_slug);
  const data = { change_id: change.id };
  return (
    <Card as="li" className="space-y-2 text-sm">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h3 className="font-bold">{labels[change.kind]} · {dashboard.teams.find(row => row.id === change.team_id)?.name}</h3>
        <Badge className={ongoing(change) ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-700'}>{statuses[change.status]}</Badge>
      </div>
      <p>{memberLabel(dashboard, change.team_id, change.requester_id)} → {change.target_id
        ? memberLabel(dashboard, change.team_id, change.target_id) : 'Equipe'}</p>
      <p className="font-medium">{description(shift)}</p>
      {other && <p>Em troca de {description(other)}</p>}
      {canAccept && <p className="text-gray-600">
        Valor líquido previsto de {formatCents(shift.rate_cents - shift.fee_cents)}. A gestão precisa aprovar a mudança.
      </p>}
      {ongoing(change) && !future && <p className="text-gray-600">O prazo desta solicitação acabou.</p>}
      {ongoing(change) && <div className="flex flex-wrap gap-2">
        {canAccept && future && <Button disabled={busy}
          onClick={() => run('accept_change', data, 'Solicitação aceita. O pedido segue para a gestão.')}>
          {change.kind === 'swap' ? 'Aceitar troca' : 'Oferecer cobertura'}
        </Button>}
        {manager && future && change.status === 'accepted' && <Button disabled={busy}
          onClick={() => run('approve_change', data, 'Mudança aprovada. A escala foi atualizada.')}>Aprovar mudança</Button>}
        {(manager || recipient) && <Button disabled={busy} variant="secondary"
          onClick={() => run('reject_change', data, 'Solicitação recusada.')}>Recusar solicitação</Button>}
        {own && <Button disabled={busy} variant="secondary"
          onClick={() => run('cancel_change', data, 'Solicitação cancelada.')}>Cancelar solicitação</Button>}
      </div>}
      <ErrorAlert error={error} />
    </Card>
  );
}

export default function Trocas(props: Props) {
  const [history, setHistory] = useState(false);
  const visible = props.dashboard.changes.filter(change => ongoing(change) !== history);
  return (
    <div className="space-y-4">
      {!props.manager && <Solicitar {...props} />}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <h2 className="font-bold text-lg">Solicitações {history ? 'encerradas' : 'em aberto'}</h2>
        <Button variant="secondary" onClick={() => setHistory(!history)}>{history ? 'Ver solicitações em aberto' : 'Ver histórico'}</Button>
      </div>
      {visible.length === 0 ? <EmptyState>Não há solicitações nesta lista.</EmptyState> :
        <ul className="space-y-3">{visible.map(change => <Pedido key={change.id} change={change} {...props} />)}</ul>}
    </div>
  );
}
