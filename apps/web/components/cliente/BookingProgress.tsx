import React from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { atendimento as t } from '../../copy/cliente/atendimento';
import type { BookingEventRow, BookingStatus } from '../../services/bookings';
import type { PaymentRow } from '../../services/payments';
import { bookingSteps } from './clientBookingModel';
import { formatDateTime } from './format';

/** The status that closes each of the 5 steps; the last one closes with the review, which is not a status. */
const STEP_STATUS: readonly (BookingStatus | null)[] = ['accepted', 'paid', 'in_progress', 'completed', null];

/**
 * The 5 steps of a booking for the client (plan SC-10), each with when it happened: what is done, which one is now and
 * what is still ahead. Before the agreement, or when it ended another way, only what happened.
 */
const BookingProgress: React.FC<{ status: BookingStatus; payments: PaymentRow[]; reviewed: boolean; reviewable?: boolean; events: BookingEventRow[] }> = ({
  status,
  payments,
  reviewed,
  reviewable = false,
  events,
}) => {
  const steps = bookingSteps(status, payments, reviewed, reviewable);
  const rows = steps
    ? t.etapas.map((label, index) => ({
        key: label,
        label,
        state: steps[index],
        event: events.filter(event => event.to_status === STEP_STATUS[index]).pop(),
      }))
    : events.map(event => ({ key: event.id, label: t.historico[event.to_status], state: 'done' as const, event }));
  return (
    <ol aria-label={t.etapasTitulo} className="space-y-3">
      {rows.map(({ key, label, state, event }) => (
        <li key={key} aria-current={state === 'current' ? 'step' : undefined} className="flex items-start gap-2">
          {state === 'done' ? (
            <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-green-600" aria-hidden="true" />
          ) : (
            <Circle size={20} className={`mt-0.5 shrink-0 ${state === 'current' ? 'text-primary' : 'text-gray-300'}`} aria-hidden="true" />
          )}
          <span className="min-w-0">
            <span className={state === 'todo' ? 'text-gray-500' : 'font-medium text-gray-800'}>{label}</span>
            <span className="sr-only">{state === 'done' ? ` (${t.etapaFeita})` : state === 'current' ? ` (${t.etapaAtual})` : ''}</span>
            {event && state === 'done' && <span className="block text-gray-600">{formatDateTime(event.at)}</span>}
            {event?.reason && <span className="block text-gray-600 whitespace-pre-line break-words">{event.reason}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
};

export default BookingProgress;
