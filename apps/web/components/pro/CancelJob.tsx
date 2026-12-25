import React, { useEffect, useId, useRef, useState } from 'react';
import { simples } from '../../copy/trabalho/simples';
import { REASON_MAX } from '../cliente/clientBookingModel';
import Button from '../ui/Button';
import { simpleInput } from '../ui/classes';

const t = simples.trabalho;

/**
 * Canceling an accepted job, with an optional reason. Asked in place and not in a window: a window puts the focus on
 * its field, and the keyboard of the phone would cover the two answers.
 */
const CancelJob: React.FC<{ sending: boolean; onCancel: (reason: string) => void }> = ({ sending, onCancel }) => {
  const id = useId();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const question = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (asking) question.current?.focus();
  }, [asking]);

  if (!asking) return <Button variant="simpleSecondary" disabled={sending} onClick={() => setAsking(true)}>{t.cancelar}</Button>;
  return (
    <form
      className="space-y-3"
      aria-labelledby={`${id}-pergunta`}
      onSubmit={event => {
        event.preventDefault();
        onCancel(reason);
      }}
    >
      <p id={`${id}-pergunta`} ref={question} tabIndex={-1} className="text-base font-bold text-gray-900 focus:outline-hidden">{t.cancelarTitulo}</p>
      <p className="text-base text-gray-700">{t.cancelarTexto}</p>
      <div>
        <label htmlFor={`${id}-motivo`} className="mb-2 block text-base text-gray-800">{t.cancelarMotivo}</label>
        <textarea id={`${id}-motivo`} rows={2} maxLength={REASON_MAX} className={simpleInput} value={reason} onChange={event => setReason(event.target.value)} />
      </div>
      <Button type="submit" variant="danger" className="w-full" disabled={sending}>{sending ? t.enviando : t.cancelarSim}</Button>
      <Button variant="simpleSecondary" disabled={sending} onClick={() => setAsking(false)}>{t.voltar}</Button>
    </form>
  );
};

export default CancelJob;
