import React, { useState } from 'react';
import { Send } from 'lucide-react';
import { proposta as t } from '../../copy/trabalho/proposta';
import { currencySymbol, formatCents } from '../../lib/money';
import ErrorAlert from '../ErrorAlert';
import QuoteAssist from './QuoteAssist';
import { inputClass, primaryButton, secondaryButton } from './styles';
import { Field } from './ui';
import { useProposal, type ProposalProps } from './useProposal';

const ProposalForm: React.FC<ProposalProps> = props => {
  const { providerId, request, today, onCancel } = props;
  const form = useProposal(props, 'atual');
  const [availableFrom, setAvailableFrom] = useState('');
  const prefix = `prop-${request.id}`;

  return (
    <form onSubmit={event => void form.submit(event, () => availableFrom)} className="mt-4 space-y-3 border-t border-gray-100 pt-4" noValidate aria-label={t.enviar}>
      <QuoteAssist providerId={providerId} request={request} onApply={form.apply} />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field id={`${prefix}-preco`} label={t.preco(currencySymbol())}>
          <input id={`${prefix}-preco`} className={inputClass} inputMode="decimal" placeholder="180,00" value={form.price} onChange={e => form.setPrice(e.target.value)} />
        </Field>
        <Field id={`${prefix}-validade`} label={t.validade}>
          <input id={`${prefix}-validade`} type="date" min={today} className={inputClass} value={form.validUntil} onChange={e => form.setValidUntil(e.target.value)} />
        </Field>
        <Field id={`${prefix}-disponivel`} label={t.disponivel}>
          <input id={`${prefix}-disponivel`} type="date" min={today} className={inputClass} value={availableFrom} onChange={e => setAvailableFrom(e.target.value)} />
        </Field>
      </div>
      {form.fee !== null && form.net !== null && (
        <p className="text-sm">
          {t.comissao(formatCents(form.fee), formatCents(form.net))}
        </p>
      )}
      <Field id={`${prefix}-mensagem`} label={t.mensagem} hint={t.mensagemDica}>
        <textarea id={`${prefix}-mensagem`} className={inputClass} rows={3} maxLength={1000} value={form.message} onChange={e => form.setMessage(e.target.value)} />
      </Field>
      <ErrorAlert error={form.error} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" className={primaryButton} disabled={form.busy}>
          <Send size={16} aria-hidden="true" /> {form.busy ? t.enviando : t.enviar}
        </button>
        <button type="button" className={secondaryButton} onClick={onCancel}>
          {t.cancelar}
        </button>
      </div>
    </form>
  );
};

export default ProposalForm;
