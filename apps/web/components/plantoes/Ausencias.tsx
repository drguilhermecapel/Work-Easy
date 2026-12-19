import { useState } from 'react';
import { Link } from 'react-router-dom';
import ErrorAlert from '../ErrorAlert';
import Button from '../ui/Button';
import Card from '../ui/Card';
import { linkClass } from '../ui/classes';
import { formatShift, shiftPeriod, type ShiftPanelProps } from './agenda';
import Horarios from './Horarios';
import { useShiftAction } from './useShiftAction';

export default function Ausencias({ dashboard, refresh }: ShiftPanelProps) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { busy, run, error } = useShiftAction(refresh);
  const period = shiftPeriod(from, to);
  return (
    <Card as="section" className="space-y-4">
      <h2 className="font-bold text-lg">Indisponibilidade</h2>
      <p className="text-sm text-gray-600">
        Bloqueie um período para descanso ou compromisso pessoal. O bloqueio vale para todas as equipes e para a sua{' '}
        <Link to="/pro/agenda" className={linkClass}>agenda de serviços</Link>. Para mudar um plantão já assumido, peça uma troca.
      </p>
      <form className="space-y-3" aria-label="Bloquear período" onSubmit={async event => {
        event.preventDefault();
        if (period && await run('block', period, 'Período bloqueado.')) {
          setFrom('');
          setTo('');
        }
      }}>
        <Horarios from={from} to={to} setFrom={setFrom} setTo={setTo} />
        {from && to && !period && <p role="alert" className="text-red-700 text-sm">O término precisa ser depois do início.</p>}
        <Button type="submit" disabled={busy || !period}>Bloquear período</Button>
      </form>
      <ErrorAlert error={error} />
      <h3 className="font-semibold">Períodos bloqueados</h3>
      {dashboard.blocks.length === 0 && <p className="text-gray-600 text-sm">Você ainda não bloqueou horários.</p>}
      <ul className="divide-y divide-gray-100">
        {dashboard.blocks.map(block => (
          <li key={block.id} className="flex items-center justify-between gap-3 flex-wrap py-2 text-sm">
            {formatShift(block)}
            <Button variant="secondary" disabled={busy} aria-label={`Desbloquear ${formatShift(block)}`}
              onClick={() => run('unblock', { id: block.id }, 'Horário liberado.')}>Desbloquear</Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
