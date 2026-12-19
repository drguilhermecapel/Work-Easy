import { Link } from 'react-router-dom';
import { AlertTriangle, CalendarDays } from 'lucide-react';
import { formatCents } from '../../lib/money';
import type { TeamShift } from '../../services/teamShifts';
import ErrorAlert from '../ErrorAlert';
import { ConfirmButton } from '../pro/ui';
import Badge from '../ui/Badge';
import Button from '../ui/Button';
import Card from '../ui/Card';
import { secondaryButton } from '../ui/classes';
import { formatShift, isUpcoming, memberLabel, occupationLabel, type ShiftPanelProps } from './agenda';
import { useShiftAction } from './useShiftAction';

const states = {
  open: ['Vaga aberta', 'bg-blue-100 text-blue-800'],
  assigned: ['A confirmar', 'bg-amber-100 text-amber-800'],
  confirmed: ['Confirmado', 'bg-green-100 text-green-800'],
  checked_in: ['Em andamento', 'bg-teal-100 text-teal-800'],
  completed: ['Concluído', 'bg-gray-100 text-gray-700'],
  no_show: ['Falta', 'bg-red-100 text-red-800'],
  canceled: ['Cancelado', 'bg-red-100 text-red-800'],
} satisfies Record<TeamShift['status'], string[]>;

interface Props extends ShiftPanelProps {
  shift: TeamShift;
  now: number;
}

function Candidaturas({ shift, dashboard, manager, refresh }: Props) {
  const { busy, error, run } = useShiftAction(refresh);
  const applicants = dashboard.applications.filter(row => row.shift_id === shift.id && row.status === 'applied');
  const applied = applicants.some(row => row.provider_id === dashboard.user_id);
  const declined = dashboard.applications.some(row =>
    row.shift_id === shift.id && row.provider_id === dashboard.user_id && row.status === 'declined');
  const eligible = dashboard.occupations.includes(shift.occupation_slug);
  const data = { shift_id: shift.id };
  return (
    <div className="border-t border-gray-100 pt-3 space-y-2">
      {manager ? <>
        <h3 className="font-semibold text-sm">Candidaturas ({applicants.length})</h3>
        {applicants.map(row => (
          <div className="flex items-center justify-between gap-2 flex-wrap" key={row.provider_id}>
            <span className="text-sm break-words">{memberLabel(dashboard, shift.team_id, row.provider_id)}</span>
            <Button disabled={busy} onClick={() => run('select', { ...data, provider_id: row.provider_id }, 'Profissional escolhido. Aguarde a confirmação.')}>
              Selecionar
            </Button>
          </div>
        ))}
      </> : !eligible ? <p className="text-sm text-gray-600">Esta vaga exige habilitação em {occupationLabel(shift.occupation_slug)}.</p> :
        <>
          {shift.conflict && <p className="flex gap-2 text-sm text-amber-900">
            <AlertTriangle aria-hidden="true" size={16} className="shrink-0" /> Este horário coincide com outro compromisso ou bloqueio.
          </p>}
          {applied && <p className="text-sm text-green-800">Candidatura enviada. Aguarde a escolha da gestão.</p>}
          {declined && <p className="text-sm text-gray-600">Você recusou a vaga.</p>}
          <div className="flex flex-wrap gap-2">
            {!applied && <Button disabled={busy || shift.conflict} onClick={() => run('apply', data, 'Candidatura enviada.')}>Candidatar-se</Button>}
            {!declined && <Button variant="secondary" disabled={busy}
              onClick={() => run('decline', data, applied ? 'Candidatura retirada.' : 'Vaga recusada.')}>
              {applied ? 'Retirar candidatura' : 'Recusar vaga'}
            </Button>}
          </div>
        </>}
      <ErrorAlert error={error} />
    </div>
  );
}

export default function Plantao(props: Props) {
  const { dashboard, shift, manager, refresh, now } = props;
  const { busy, error, run } = useShiftAction(refresh);
  const team = dashboard.teams.find(row => row.id === shift.team_id);
  const [label, colors] = states[shift.status];
  const mine = !manager && shift.provider_id === dashboard.user_id;
  const upcoming = isUpcoming(shift, now);
  const hasChange = dashboard.changes.some(row => (row.shift_id === shift.id || row.other_shift_id === shift.id)
    && (row.status === 'pending' || row.status === 'accepted'));
  const point = (manager && shift.status === 'assigned') || ((mine || manager) && ['confirmed', 'checked_in', 'completed', 'no_show'].includes(shift.status));
  const noPayment = shift.status === 'no_show' || shift.status === 'canceled';
  const data = { shift_id: shift.id };

  return (
    <Card as="li" className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge className={colors}>{label}</Badge>
            {mine && <span className="text-primary text-xs font-semibold">Meu plantão</span>}
          </div>
          <h3 className="text-base font-bold">{occupationLabel(shift.occupation_slug)}</h3>
          <p className="flex items-center gap-2 text-sm font-medium">
            <CalendarDays className="shrink-0 text-primary" size={16} aria-hidden="true" /> {formatShift(shift)}
          </p>
          {team && <p className="text-gray-600 text-sm break-words">{team.name} · {team.unit} · {team.sector}</p>}
          {shift.provider_id && !mine && <p className="text-sm">Responsável · {memberLabel(dashboard, shift.team_id, shift.provider_id)}</p>}
        </div>
        <div className="text-sm space-y-1">
          <p className="font-bold text-base">{noPayment ? 'Sem cobrança' : formatCents(shift.rate_cents)}</p>
          <p className="text-gray-600">{shift.intermediated ? 'Pelo Work Easy' : 'Escala interna'}</p>
          {!manager && !noPayment && shift.intermediated && (mine || shift.status === 'open') && <p className="text-gray-600">
            Comissão prevista{shift.fee_cents > 0 && ' de 10%'} · {formatCents(shift.fee_cents)}<br />
            Líquido previsto de {formatCents(shift.rate_cents - shift.fee_cents)}
          </p>}
        </div>
      </div>
      {shift.status === 'open' && (Date.parse(shift.starts_at) > now ? <Candidaturas {...props} /> :
        <p className="text-sm text-gray-600">O período de candidatura terminou.</p>)}
      <div className="flex flex-wrap gap-2 items-center empty:hidden">
        {mine && !upcoming && shift.status === 'assigned' && (
          <p className="text-sm text-amber-900">O prazo para confirmar terminou. Entre em contato com a gestão da equipe.</p>
        )}
        {mine && upcoming && shift.status === 'assigned' &&
          <Button disabled={busy} onClick={() => run('confirm', data, 'Presença confirmada.')}>Confirmar presença</Button>}
        {mine && upcoming && <Link to={hasChange ? '?aba=trocas' : `?aba=trocas&turno=${shift.id}`} className={secondaryButton}>
          {hasChange ? 'Acompanhar solicitação' : 'Trocar ou passar plantão'}
        </Link>}
        {point && <Link to={`?aba=ponto&turno=${shift.id}`} className={secondaryButton}>
          {!manager && (shift.status === 'confirmed' || shift.status === 'checked_in') ? 'Registrar ponto' : 'Ver ponto'}
        </Link>}
        {manager && ['open', 'assigned', 'confirmed'].includes(shift.status) &&
          <ConfirmButton disabled={busy} label="Cancelar plantão" confirmLabel="Sim, cancelar"
            question={`Cancelar o plantão de ${formatShift(shift)}?`}
            onConfirm={async () => { await run('cancel', data, 'Plantão cancelado.'); }} />}
      </div>
      <ErrorAlert error={error} />
    </Card>
  );
}
