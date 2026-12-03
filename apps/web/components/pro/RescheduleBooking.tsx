import React, { useState } from 'react';
import { AppError } from '../../lib/errors';
import type { Period } from '../../lib/tstzrange';
import { hasCalendarConflict, type BookingView, type TimeOffEntry } from '../../services/proAgenda';
import { formatPeriodBR, toPeriod } from '../../services/proFormat';
import ErrorAlert from '../ErrorAlert';
import { CopyButton, Field } from './ui';
import { inputClass, primaryButton, secondaryButton } from './styles';

export default function RescheduleBooking({ booking, bookings, timeOff, today }: {
  booking: BookingView;
  bookings: BookingView[];
  timeOff: TimeOffEntry[];
  today: string;
}) {
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [proposal, setProposal] = useState<Period | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState<unknown>(null);
  const id = `reagendar-${booking.id}`;

  const clearProposal = () => {
    setProposal(null);
    setMessage('');
    setError(null);
  };

  const isAvailable = (period: Period) =>
    !hasCalendarConflict(bookings, timeOff, period, booking.id);

  const hasConflict = proposal !== null && !isAvailable(proposal);

  const prepare = (event: React.FormEvent) => {
    event.preventDefault();
    clearProposal();
    try {
      const period = toPeriod(day, start, end);
      if (period.start.getTime() <= Date.now()) {
        throw new AppError('invalid_input', { message: 'Escolha um horário futuro.' });
      }
      if (period.start.getTime() === booking.period.start.getTime() && period.end.getTime() === booking.period.end.getTime()) {
        throw new AppError('invalid_input', { message: 'Escolha um horário diferente do horário atual.' });
      }
      if (!isAvailable(period)) throw new AppError('slot_unavailable');
      setProposal(period);
      const greeting = booking.clientName ? `Olá, ${booking.clientName}!` : 'Olá!';
      setMessage(`${greeting} Podemos mudar o atendimento de ${formatPeriodBR(booking.period)} para ${formatPeriodBR(period)}? Você confirma o novo horário?`);
    } catch (err) {
      setError(err);
    }
  };

  return (
    <div className="mt-3 space-y-2">
      <button type="button" className={secondaryButton} aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>
        {open ? 'Fechar proposta de reagendamento' : 'Preparar reagendamento'}
      </button>
      {open && (
        <form id={id} aria-label="Proposta de reagendamento" className="space-y-3 rounded-xl border border-gray-200 p-3" onSubmit={prepare} noValidate>
          <p className="text-sm text-gray-700">O horário atual segue reservado enquanto você combina a mudança com o cliente.</p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field id={`${id}-dia`} label="Novo dia">
              <input id={`${id}-dia`} type="date" min={today} className={inputClass} value={day} onChange={event => { setDay(event.target.value); clearProposal(); }} />
            </Field>
            <Field id={`${id}-inicio`} label="Novo início">
              <input id={`${id}-inicio`} type="time" className={inputClass} value={start} onChange={event => { setStart(event.target.value); clearProposal(); }} />
            </Field>
            <Field id={`${id}-fim`} label="Novo término">
              <input id={`${id}-fim`} type="time" className={inputClass} value={end} onChange={event => { setEnd(event.target.value); clearProposal(); }} />
            </Field>
          </div>
          <button type="submit" className={primaryButton}>Preparar mensagem</button>
          <ErrorAlert error={error} />
          {proposal && (
            <>
              <Field id={`${id}-mensagem`} label="Mensagem de reagendamento">
                <textarea id={`${id}-mensagem`} className={inputClass} rows={3} maxLength={1000} value={message} onChange={event => setMessage(event.target.value)} />
              </Field>
              {hasConflict ? (
                <ErrorAlert error={new AppError('slot_unavailable')} />
              ) : message.trim() && <CopyButton text={message} label="Copiar proposta" />}
            </>
          )}
        </form>
      )}
    </div>
  );
}
