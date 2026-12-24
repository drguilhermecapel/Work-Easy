import React from 'react';
import { CheckCircle2, Circle } from 'lucide-react';
import { atendimento as t } from '../../copy/cliente/atendimento';
import { bookingSteps } from './clientBookingModel';
import type { BookingStatus } from '../../services/bookings';
import type { PaymentRow } from '../../services/payments';

/** The 5 steps of a booking for the client (plan SC-10): what is done and which one is now. */
const BookingProgress: React.FC<{ status: BookingStatus; payments: PaymentRow[]; reviewed: boolean }> = ({ status, payments, reviewed }) => {
  const steps = bookingSteps(status, payments, reviewed);
  if (!steps) return null;
  return (
    <section aria-labelledby="etapas-servico" className="space-y-2">
      <h2 id="etapas-servico" className="text-base font-semibold text-gray-800">{t.etapasTitulo}</h2>
      <ol className="flex flex-wrap gap-x-4 gap-y-2">
        {t.etapas.map((label, index) => {
          const done = steps[index] === 'done';
          const current = steps[index] === 'current';
          return (
            <li key={label} aria-current={current ? 'step' : undefined} className="flex items-center gap-1.5 text-base">
              {done ? (
                <CheckCircle2 size={20} className="shrink-0 text-green-600" aria-hidden="true" />
              ) : (
                <Circle size={20} className={`shrink-0 ${current ? 'text-primary' : 'text-gray-300'}`} aria-hidden="true" />
              )}
              <span className={done || current ? 'font-medium text-gray-800' : 'text-gray-500'}>{label}</span>
              <span className="sr-only">{done ? ` (${t.etapaFeita})` : current ? ` (${t.etapaAtual})` : ''}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
};

export default BookingProgress;
